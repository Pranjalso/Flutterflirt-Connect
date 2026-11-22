"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.createRealtime = createRealtime;
const socket_io_1 = require("socket.io");
const redis_adapter_1 = require("@socket.io/redis-adapter");
const config_1 = require("../config");
const db_1 = require("../lib/db");
const logger_1 = require("../lib/logger");
const redis_1 = require("../lib/redis");
const tokens_1 = require("../lib/tokens");
const hub_1 = require("./hub");
const presence_1 = require("./presence");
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
function createRealtime(http) {
    const io = new socket_io_1.Server(http, {
        cors: { origin: config_1.corsOrigins, credentials: true },
        pingInterval: 25000,
        pingTimeout: 20000,
    });
    io.adapter((0, redis_adapter_1.createAdapter)(redis_1.pubClient, redis_1.subClient)); // fan-out across all API instances
    (0, hub_1.setIO)(io);
    io.use((socket, next) => {
        try {
            const token = socket.handshake.auth?.token;
            if (!token)
                return next(new Error('unauthorized'));
            const claims = (0, tokens_1.verifyAccessToken)(token);
            socket.data.userId = claims.sub;
            next();
        }
        catch {
            next(new Error('unauthorized'));
        }
    });
    io.on('connection', async (socket) => {
        const userId = socket.data.userId;
        socket.join(`user:${userId}`);
        // Subscribe to every channel the user belongs to and each workspace they're in.
        const [channels, workspaces] = await Promise.all([
            (0, db_1.query)(`SELECT channel_id FROM channel_members WHERE user_id = $1`, [userId]),
            (0, db_1.query)(`SELECT workspace_id FROM workspace_members WHERE user_id = $1 AND deactivated_at IS NULL`, [userId]),
        ]);
        channels.forEach((c) => socket.join(`channel:${c.channel_id}`));
        workspaces.forEach((w) => socket.join(`ws:${w.workspace_id}`));
        const broadcastPresence = (presence) => workspaces.forEach((w) => io.to(`ws:${w.workspace_id}`).emit('presence.changed', { user_id: userId, presence }));
        if (await (0, presence_1.socketConnected)(userId, socket.id))
            broadcastPresence('active');
        socket.on('heartbeat', () => (0, presence_1.heartbeat)(userId));
        // Typing indicator: throttled to one event / 3s per user per channel.
        socket.on('typing', async (p) => {
            if (!p?.channel_id || !socket.rooms.has(`channel:${p.channel_id}`))
                return;
            const ok = await redis_1.redis.set(`typing:${userId}:${p.channel_id}`, '1', 'EX', 3, 'NX');
            if (ok)
                socket.to(`channel:${p.channel_id}`).emit('typing', { channel_id: p.channel_id, user_id: userId });
        });
        socket.on('presence.away', async (p) => {
            await (0, presence_1.setAway)(userId, !!p?.away);
            broadcastPresence(p?.away ? 'away' : 'active');
        });
        socket.on('disconnect', async () => {
            if (await (0, presence_1.socketDisconnected)(userId, socket.id))
                broadcastPresence('offline');
        });
        logger_1.logger.debug({ userId, socket: socket.id }, 'socket connected');
    });
    return io;
}
