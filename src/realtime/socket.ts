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
      if (!token) {
        if (socket.handshake.auth?.guest) {
          socket.data.isGuest = true;
          socket.data.userId = `guest:${socket.id}`;
          return next();
        }
        return next(new Error('unauthorized'));
      }
      const claims = verifyAccessToken(token);
      socket.data.userId = claims.sub;
      next();
    } catch {
      next(new Error('unauthorized'));
    }
  });

  const meetRooms = new Map<
    string,
    {
      hostSocketId: string;
      peers: Map<string, string>; // socketId -> displayName
      blockedNames: Set<string>;
    }
  >();

  io.on('connection', async (socket) => {
    const userId: string = socket.data.userId;

    // Google Meet-style Instant Meeting signaling (works for both guests and signed-in users)
    socket.on('meet.create', (payload: { roomId: string; name: string }) => {
      const { roomId, name } = payload || {};
      if (!roomId) return;
      const peers = new Map<string, string>();
      peers.set(socket.id, name || 'Host');
      meetRooms.set(roomId, { hostSocketId: socket.id, peers, blockedNames: new Set() });
      socket.join(`meet:${roomId}`);
      socket.emit('meet.created', { roomId });
    });

    socket.on('meet.request_join', (payload: { roomId: string; name: string }) => {
      const { roomId, name } = payload || {};
      let room = meetRooms.get(roomId);
      if (!room && roomId?.startsWith('huddle-')) {
        const peers = new Map<string, string>();
        peers.set(socket.id, name || 'Member');
        room = { hostSocketId: socket.id, peers, blockedNames: new Set() };
        meetRooms.set(roomId, room);
        socket.join(`meet:${roomId}`);
        socket.emit('meet.join_accepted', {
          roomId,
          peers: Array.from(room.peers.entries()).map(([id, n]) => ({ id, name: n })),
        });
        return;
      }
      if (!room) {
        socket.emit('meet.error', { message: 'Meeting not found or has ended.' });
        return;
      }
      if (room.blockedNames.has((name || '').trim().toLowerCase())) {
        socket.emit('meet.error', { message: 'You have been removed from this meeting by the host.' });
        return;
      }
      if (room.hostSocketId === socket.id || roomId?.startsWith('huddle-')) {
        room.peers.set(socket.id, name || 'Member');
        socket.join(`meet:${roomId}`);
        socket.emit('meet.join_accepted', {
          roomId,
          peers: Array.from(room.peers.entries()).map(([id, n]) => ({ id, name: n })),
        });
        if (room.hostSocketId !== socket.id) {
          io.to(`meet:${roomId}`).emit('meet.peer_joined', {
            peerId: socket.id,
            name: name || 'Member',
          });
        }
        return;
      }
      socket.data.pendingMeetName = name || 'Guest';
      const hostSocket = io.sockets.sockets.get(room.hostSocketId);
      if (hostSocket) {
        hostSocket.emit('meet.join_request', {
          requestId: socket.id,
          name: name || 'Guest',
          roomId,
        });
      } else {
        io.to(room.hostSocketId).emit('meet.join_request', {
          requestId: socket.id,
          name: name || 'Guest',
          roomId,
        });
      }
    });

    socket.on('meet.respond_join', (payload: { roomId: string; requestId: string; accepted: boolean }) => {
      const { roomId, requestId, accepted } = payload || {};
      const room = meetRooms.get(roomId);
      if (!room || room.hostSocketId !== socket.id) return;

      const guestSocket = io.sockets.sockets.get(requestId);
      if (!guestSocket) return;

      if (accepted) {
        const guestName = (guestSocket.data.pendingMeetName as string) || 'Guest';
        room.peers.set(requestId, guestName);
        guestSocket.join(`meet:${roomId}`);
        guestSocket.emit('meet.join_accepted', {
          roomId,
          peers: Array.from(room.peers.entries()).map(([id, n]) => ({ id, name: n })),
        });
        io.to(`meet:${roomId}`).emit('meet.peer_joined', {
          peerId: requestId,
          name: guestName,
        });
      } else {
        guestSocket.emit('meet.join_declined', { roomId });
      }
    });

    socket.on('meet.signal', (payload: { targetId: string; signal: unknown }) => {
      if (!payload?.targetId) return;
      io.to(payload.targetId).emit('meet.signal', {
        fromId: socket.id,
        signal: payload.signal,
      });
    });

    socket.on('meet.screen_share', (payload: { roomId: string; sharing: boolean }) => {
      if (!payload?.roomId) return;
      io.to(`meet:${payload.roomId}`).emit('meet.screen_share', {
        peerId: socket.id,
        sharing: !!payload.sharing,
      });
    });

    socket.on('meet.hand_raise', (payload: { roomId: string; raised: boolean; name?: string }) => {
      if (!payload?.roomId) return;
      io.to(`meet:${payload.roomId}`).emit('meet.hand_raise', {
        peerId: socket.id,
        raised: !!payload.raised,
        name: payload.name || 'Guest',
      });
    });

    socket.on('meet.block_user', (payload: { roomId: string; targetId: string }) => {
      const room = meetRooms.get(payload?.roomId);
      if (!room || room.hostSocketId !== socket.id || !payload?.targetId) return;
      const targetName = room.peers.get(payload.targetId);
      if (targetName) {
        room.blockedNames.add(targetName.trim().toLowerCase());
      }
      room.peers.delete(payload.targetId);
      const targetSocket = io.sockets.sockets.get(payload.targetId);
      if (targetSocket) {
        targetSocket.leave(`meet:${payload.roomId}`);
        targetSocket.emit('meet.blocked', { roomId: payload.roomId });
      }
      io.to(`meet:${payload.roomId}`).emit('meet.peer_left', { peerId: payload.targetId });
    });

    socket.on('meet.end_all', (payload: { roomId: string }) => {
      const room = meetRooms.get(payload?.roomId);
      if (!room || room.hostSocketId !== socket.id) return;
      io.to(`meet:${payload.roomId}`).emit('meet.ended', { roomId: payload.roomId });
      meetRooms.delete(payload.roomId);
    });

    socket.on('meet.leave', (payload: { roomId: string }) => {
      const room = meetRooms.get(payload?.roomId);
      if (!room) return;
      room.peers.delete(socket.id);
      socket.leave(`meet:${payload.roomId}`);
      socket.to(`meet:${payload.roomId}`).emit('meet.peer_left', { peerId: socket.id });
      if (room.peers.size === 0) meetRooms.delete(payload.roomId);
    });

    if (socket.data.isGuest) {
      socket.on('disconnect', () => {
        for (const [roomId, room] of meetRooms.entries()) {
          if (room.peers.has(socket.id)) {
            room.peers.delete(socket.id);
            socket.to(`meet:${roomId}`).emit('meet.peer_left', { peerId: socket.id });
            if (room.peers.size === 0) meetRooms.delete(roomId);
          }
        }
      });
      return;
    }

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

    socket.on('huddle.screen_share', (p: { channel_id?: string; sharing?: boolean }) => {
      if (!p?.channel_id) return;
      io.to(`channel:${p.channel_id}`).emit('huddle.screen_share', {
        channel_id: p.channel_id,
        userId,
        sharing: !!p.sharing,
      });
    });

    socket.on('disconnect', async () => {
      if (await socketDisconnected(userId, socket.id)) broadcastPresence('offline');
    });

    logger.debug({ userId, socket: socket.id }, 'socket connected');
  });

  return io;
}
