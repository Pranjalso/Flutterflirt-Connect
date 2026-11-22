import { NextFunction, Request, Response } from 'express';
import { redis } from '../lib/redis';

/** Fixed-window rate limiter backed by Redis, so it works across many API instances. */
export function rateLimit(opts: { windowSec: number; max: number; prefix: string }) {
  return async (req: Request, res: Response, next: NextFunction) => {
    const who = req.user?.id ?? req.ip ?? 'anon';
    const key = `rl:${opts.prefix}:${who}:${Math.floor(Date.now() / 1000 / opts.windowSec)}`;
    try {
      const n = await redis.incr(key);
      if (n === 1) await redis.expire(key, opts.windowSec);
      if (n > opts.max) return res.status(429).json({ error: 'Too many requests' });
    } catch {
      /* fail open if Redis is down */
    }
    next();
  };
}
