import Redis from 'ioredis';
import { config } from '../config';

// One connection for commands, two dedicated ones for the Socket.IO pub/sub adapter.
export const redis = new Redis(config.REDIS_URL, { maxRetriesPerRequest: 3 });
export const pubClient = new Redis(config.REDIS_URL);
export const subClient = pubClient.duplicate();
