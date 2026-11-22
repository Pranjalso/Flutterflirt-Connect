import { redis } from '../lib/redis';

/**
 * Presence = count of live sockets per user in Redis (works across many API nodes).
 * Each socket heartbeats every 30s; the TTL (90s) cleans up after crashed nodes.
 */
const key = (userId: string) => `presence:${userId}`;
const TTL = 90;

export async function socketConnected(userId: string, socketId: string) {
  const before = await redis.scard(key(userId));
  await redis.multi().sadd(key(userId), socketId).expire(key(userId), TTL).exec();
  return before === 0; // true = user just came online
}

export async function socketDisconnected(userId: string, socketId: string) {
  await redis.srem(key(userId), socketId);
  return (await redis.scard(key(userId))) === 0; // true = user went offline
}

export const heartbeat = (userId: string) => redis.expire(key(userId), TTL);

export async function setAway(userId: string, away: boolean) {
  if (away) await redis.set(`away:${userId}`, '1', 'EX', 60 * 60 * 12);
  else await redis.del(`away:${userId}`);
}

export async function getPresence(userIds: string[]): Promise<Record<string, 'active' | 'away' | 'offline'>> {
  if (!userIds.length) return {};
  const pipe = redis.pipeline();
  userIds.forEach((id) => pipe.scard(key(id)).exists(`away:${id}`));
  const out = (await pipe.exec()) ?? [];
  const result: Record<string, 'active' | 'away' | 'offline'> = {};
  userIds.forEach((id, i) => {
    const sockets = Number(out[i * 2]?.[1] ?? 0);
    const away = Number(out[i * 2 + 1]?.[1] ?? 0);
    result[id] = sockets === 0 ? 'offline' : away ? 'away' : 'active';
  });
  return result;
}
