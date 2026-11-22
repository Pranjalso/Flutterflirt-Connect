"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.rateLimit = rateLimit;
const redis_1 = require("../lib/redis");
/** Fixed-window rate limiter backed by Redis, so it works across many API instances. */
function rateLimit(opts) {
    return async (req, res, next) => {
        const who = req.user?.id ?? req.ip ?? 'anon';
        const key = `rl:${opts.prefix}:${who}:${Math.floor(Date.now() / 1000 / opts.windowSec)}`;
        try {
            const n = await redis_1.redis.incr(key);
            if (n === 1)
                await redis_1.redis.expire(key, opts.windowSec);
            if (n > opts.max)
                return res.status(429).json({ error: 'Too many requests' });
        }
        catch {
            /* fail open if Redis is down */
        }
        next();
    };
}
