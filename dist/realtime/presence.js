"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.heartbeat = void 0;
exports.socketConnected = socketConnected;
exports.socketDisconnected = socketDisconnected;
exports.setAway = setAway;
exports.getPresence = getPresence;
const redis_1 = require("../lib/redis");
/**
 * Presence = count of live sockets per user in Redis (works across many API nodes).
 * Each socket heartbeats every 30s; the TTL (90s) cleans up after crashed nodes.
 */
const key = (userId) => `presence:${userId}`;
const TTL = 90;
async function socketConnected(userId, socketId) {
    const before = await redis_1.redis.scard(key(userId));
    await redis_1.redis.multi().sadd(key(userId), socketId).expire(key(userId), TTL).exec();
    return before === 0; // true = user just came online
}
async function socketDisconnected(userId, socketId) {
    await redis_1.redis.srem(key(userId), socketId);
    return (await redis_1.redis.scard(key(userId))) === 0; // true = user went offline
}
const heartbeat = (userId) => redis_1.redis.expire(key(userId), TTL);
exports.heartbeat = heartbeat;
async function setAway(userId, away) {
    if (away)
        await redis_1.redis.set(`away:${userId}`, '1', 'EX', 60 * 60 * 12);
    else
        await redis_1.redis.del(`away:${userId}`);
}
async function getPresence(userIds) {
    if (!userIds.length)
        return {};
    const pipe = redis_1.redis.pipeline();
    userIds.forEach((id) => pipe.scard(key(id)).exists(`away:${id}`));
    const out = (await pipe.exec()) ?? [];
    const result = {};
    userIds.forEach((id, i) => {
        const sockets = Number(out[i * 2]?.[1] ?? 0);
        const away = Number(out[i * 2 + 1]?.[1] ?? 0);
        result[id] = sockets === 0 ? 'offline' : away ? 'away' : 'active';
    });
    return result;
}
