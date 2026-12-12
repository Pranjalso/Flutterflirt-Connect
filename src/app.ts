import express from 'express';
import { AccessToken } from 'livekit-server-sdk';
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
  // Public guest-friendly LiveKit token for Google Meet-style Instant Meetings
  api.post('/meet/:roomId/token', async (req, res, next) => {
    try {
      const apiKey = process.env.LIVEKIT_API_KEY;
      const apiSecret = process.env.LIVEKIT_API_SECRET;
      const url = process.env.LIVEKIT_URL;
      if (!apiKey || !apiSecret || !url) {
        return res.status(503).json({ error: 'LiveKit is not configured on server' });
      }
      const name = String(req.body?.name || 'Guest').slice(0, 60);
      const identity = String(req.body?.identity || `guest-${Math.random().toString(36).slice(2, 10)}`);
      const at = new AccessToken(apiKey, apiSecret, { identity, name, ttl: '6h' });
      at.addGrant({
        roomJoin: true,
        room: `meet-${req.params.roomId}`,
        canPublish: true,
        canSubscribe: true,
      });
      const token = await at.toJwt();
      res.json({ token, url });
    } catch (err) {
      next(err);
    }
  });

  api.use(collaborationRoutes);
  api.use(adminRoutes);

  // Public guest-friendly LiveKit token (mounted before /api/v1 auth middlewares)
  app.post('/api/v1/meet/:roomId/token', async (req, res, next) => {
    try {
      const apiKey = process.env.LIVEKIT_API_KEY;
      const apiSecret = process.env.LIVEKIT_API_SECRET;
      const url = process.env.LIVEKIT_URL;
      if (!apiKey || !apiSecret || !url) {
        return res.status(503).json({ error: 'LiveKit is not configured on server' });
      }
      const name = String(req.body?.name || 'Guest').slice(0, 60);
      const identity = String(req.body?.identity || `guest-${Math.random().toString(36).slice(2, 10)}`);
      const at = new AccessToken(apiKey, apiSecret, { identity, name, ttl: '6h' });
      at.addGrant({
        roomJoin: true,
        room: `meet-${req.params.roomId}`,
        canPublish: true,
        canSubscribe: true,
      });
      const token = await at.toJwt();
      res.json({ token, url });
    } catch (err) {
      next(err);
    }
  });

  // Public live caption translation for Google Meet-style Instant Meetings
  app.post('/api/v1/meet/translate', async (req, res) => {
    try {
      const text = String(req.body?.text || '').trim();
      const targetLang = String(req.body?.targetLang || 'English').trim();
      if (!text) return res.json({ translated: '' });
      const apiKey = process.env.GEMINI_API_KEY;
      if (!apiKey) return res.json({ translated: text });
      const r = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${apiKey}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [
              {
                parts: [
                  {
                    text: `Translate the following spoken caption to ${targetLang}. Return ONLY the translated text without quotes or explanation:\n${text}`,
                  },
                ],
              },
            ],
          }),
        }
      );
      const data: any = await r.json();
      const translated =
        data?.candidates?.[0]?.content?.parts?.[0]?.text?.trim() || text;
      res.json({ translated });
    } catch {
      res.json({ translated: String(req.body?.text || '') });
    }
  });

  // Public AI Meeting Summary for Google Meet-style Instant Meetings
  app.post('/api/v1/meet/summary', async (req, res) => {
    try {
      const messages = Array.isArray(req.body?.messages) ? req.body.messages : [];
      const participants = Array.isArray(req.body?.participants) ? req.body.participants : [];
      const transcript = messages
        .map((m: any) => `[${m.time || ''}] ${m.sender || 'Guest'}: ${m.text || ''}`)
        .join('\n');
      const apiKey = process.env.GEMINI_API_KEY;
      if (!apiKey || !transcript.trim()) {
        return res.json({
          summary: `Participants (${participants.length}): ${participants.join(', ') || 'Host'}\n\nMessages (${messages.length}):\n${transcript || 'No chat messages recorded.'}`,
        });
      }
      const r = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${apiKey}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [
              {
                parts: [
                  {
                    text: `Summarize this meeting concisely with bullet points (Participants, Key Points, Action Items):\nParticipants: ${participants.join(', ')}\n\nChat Transcript:\n${transcript}`,
                  },
                ],
              },
            ],
          }),
        }
      );
      const data: any = await r.json();
      const summary =
        data?.candidates?.[0]?.content?.parts?.[0]?.text?.trim() ||
        `Participants: ${participants.join(', ')}\n\n${transcript}`;
      res.json({ summary });
    } catch {
      res.json({ summary: 'Meeting ended.' });
    }
  });

  app.use('/api/v1/auth', authRoutes);
  app.use('/api/v1', fileRoutes);
  app.use('/api/v1', api);
  app.use('/hooks', webhookPublic);

  app.use((_req, res) => res.status(404).json({ error: 'Not found' }));
  app.use(errorHandler);

  return app;
}
