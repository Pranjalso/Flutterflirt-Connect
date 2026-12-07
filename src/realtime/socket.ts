import type { Server as HttpServer } from 'http';
import { Server } from 'socket.io';
import { createAdapter } from '@socket.io/redis-adapter';
import { corsOrigins } from '../config';
import { query } from '../lib/db';
import { logger } from '../lib/logger';
import { pubClient, redis, subClient } from '../lib/redis';
import { verifyAccessToken } from '../lib/tokens';
import { setIO } from './hub';
import { heartbeat, setAway, socketConnected, socketDisconnected } from './presence';

/**
 * Client connects with: io(URL, { auth: { token: <accessToken> } })
 *
 * Server -> client events:
 * message.new, message.updated, message.deleted, thread.reply,
 * reaction.added, reaction.removed, pin.added, pin.removed,
 * channel.created, channel.updated, channel.read, member.joined,
 * member.channel_joined, member.channel_left, presence.changed,
 * typing, notification, workspace.updated
 *
 * Client -> server events:
 * typing { channel_id }, presence.away { away }, heartbeat
 */
export function createRealtime(http: HttpServer) {
  const io = new Server(http, {
    cors: { origin: corsOrigins, credentials: true },
    pingInterval: 25000,
    pingTimeout: 20000,
  });
  io.adapter(createAdapter(pubClient, subClient)); // fan-out across all API instances
  setIO(io);

  io.use((socket, next) => {
    try {
      const token = socket.handshake.auth?.token as string | undefined;
      if (!token) return next(new Error('unauthorized'));
      const claims = verifyAccessToken(token);
      socket.data.userId = claims.sub;
      next();
    } catch {
      next(new Error('unauthorized'));
    }
  });

  io.on('connection', async (socket) => {
    const userId: string = socket.data.userId;
    socket.join(`user:${userId}`);

    // Subscribe to every channel the user belongs to and each workspace they're in.
    const [channels, workspaces] = await Promise.all([
      query<{ channel_id: string }>(`SELECT channel_id FROM channel_members WHERE user_id = $1`, [userId]),
      query<{ workspace_id: string }>(
        `SELECT workspace_id FROM workspace_members WHERE user_id = $1 AND deactivated_at IS NULL`,
        [userId],
      ),
    ]);
    channels.forEach((c) => socket.join(`channel:${c.channel_id}`));
    workspaces.forEach((w) => socket.join(`ws:${w.workspace_id}`));

    const broadcastPresence = (presence: string) =>
      workspaces.forEach((w) =>
        io.to(`ws:${w.workspace_id}`).emit('presence.changed', { user_id: userId, presence }),
      );

    if (await socketConnected(userId, socket.id)) broadcastPresence('active');

    socket.on('heartbeat', () => heartbeat(userId));

    // Typing indicator: throttled to one event / 3s per user per channel.
    socket.on('typing', async (p: { channel_id?: string }) => {
      if (!p?.channel_id || !socket.rooms.has(`channel:${p.channel_id}`)) return;
      const ok = await redis.set(`typing:${userId}:${p.channel_id}`, '1', 'EX', 3, 'NX');
      if (ok) socket.to(`channel:${p.channel_id}`).emit('typing', { channel_id: p.channel_id, user_id: userId });
    });

    socket.on('presence.away', async (p: { away?: boolean }) => {
      await setAway(userId, !!p?.away);
      broadcastPresence(p?.away ? 'away' : 'active');
    });

    // Huddle realtime events (join/leave, reactions, WebRTC signaling)
    socket.on('huddle.join', async (p: { channel_id?: string }) => {
      if (!p?.channel_id) return;
      const room = `huddle:${p.channel_id}`;
      const existing = await io.in(room).fetchSockets();
      const peerIds = [...new Set(existing.map((s) => (s.data as { userId?: string })?.userId).filter(Boolean))]
        .filter((id) => id !== userId);
      socket.join(room);
      socket.emit('huddle.peers', { channel_id: p.channel_id, peers: peerIds });
      socket.to(room).emit('huddle.peer_joined', {
        channel_id: p.channel_id,
        user_id: userId,
      });
    });

    socket.on('huddle.leave', (p: { channel_id?: string }) => {
      if (!p?.channel_id) return;
      socket.leave(`huddle:${p.channel_id}`);
      socket.to(`huddle:${p.channel_id}`).emit('huddle.peer_left', {
        channel_id: p.channel_id,
        user_id: userId,
      });
    });

    socket.on('huddle.reaction', (p: { channel_id?: string; emoji?: string }) => {
      if (!p?.channel_id || !p?.emoji) return;
      io.to(`channel:${p.channel_id}`).emit('huddle.reaction', {
        channel_id: p.channel_id,
        user_id: userId,
        emoji: p.emoji,
      });
    });

    socket.on('huddle.signal', (p: { channel_id?: string; to?: string; signal?: unknown }) => {
      if (!p?.channel_id || !p?.signal) return;
      const targetRoom = p.to ? `user:${p.to}` : `huddle:${p.channel_id}`;
      socket.to(targetRoom).emit('huddle.signal', {
        channel_id: p.channel_id,
        from: userId,
        signal: p.signal,
      });
    });

    socket.on('disconnect', async () => {
      if (await socketDisconnected(userId, socket.id)) broadcastPresence('offline');
    });

    logger.debug({ userId, socket: socket.id }, 'socket connected');
  });

  return io;
}
