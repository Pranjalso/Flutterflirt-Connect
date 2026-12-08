import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import pinoHttp from 'pino-http';
import { corsOrigins } from './config';
import { pool } from './lib/db';
import { errorHandler } from './lib/errors';
import { logger } from './lib/logger';
import { redis } from './lib/redis';
import authRoutes from './routes/auth';
import workspaceRoutes, { inviteRouter } from './routes/workspaces';
import channelRoutes from './routes/channels';
import messageRoutes from './routes/messages';
import fileRoutes from './routes/files';
import searchRoutes from './routes/search';
import { webhookAdmin, webhookPublic } from './routes/webhooks';
import productivityRoutes from './routes/productivity';
import collaborationRoutes from './routes/collaboration';
import adminRoutes from './routes/admin';

export function createApp() {
  const app = express();
  app.set('trust proxy', 1); // behind Nginx
  app.use(helmet());
  app.use(cors({ origin: corsOrigins, credentials: true }));
  app.use(express.json({ limit: '1mb' }));
  app.use(pinoHttp({ logger, autoLogging: { ignore: (req) => req.url === '/health' } }));

  app.get('/health', async (_req, res) => {
    try {
      await pool.query('SELECT 1');
      await redis.ping();
      res.json({ status: 'ok' });
    } catch {
      res.status(503).json({ status: 'degraded' });
    }
  });

  const api = express.Router();
  api.use('/auth', authRoutes);
  api.use('/workspaces', workspaceRoutes);
  api.use('/invites', inviteRouter);
  api.use(channelRoutes);
  api.use(messageRoutes);
  api.use(fileRoutes);
  api.use(searchRoutes);
  api.use(webhookAdmin);
  api.use(productivityRoutes);
  api.use(collaborationRoutes);
  api.use(adminRoutes);

  app.use('/api/v1/auth', authRoutes);
  app.use('/api/v1', fileRoutes);
  app.use('/api/v1', api);
  app.use('/hooks', webhookPublic);

  app.use((_req, res) => res.status(404).json({ error: 'Not found' }));
  app.use(errorHandler);

  return app;
}
