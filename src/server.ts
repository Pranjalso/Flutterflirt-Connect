import http from 'http';
import { config } from './config';
import { createApp } from './app';
import { pool } from './lib/db';
import { logger } from './lib/logger';
import { pubClient, redis, subClient } from './lib/redis';
import { createRealtime } from './realtime/socket';

const server = http.createServer(createApp());
const io = createRealtime(server);

server.listen(config.PORT, () => logger.info(`FlutterFlirt Connect API listening on :${config.PORT}`));

async function shutdown(signal: string) {
  logger.info(`${signal} received, shutting down`);
  io.close();
  server.close();
  await Promise.allSettled([pool.end(), redis.quit(), pubClient.quit(), subClient.quit()]);
  process.exit(0);
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
