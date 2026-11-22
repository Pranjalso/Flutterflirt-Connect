import { Router } from 'express';
import { z } from 'zod';
import { one, query } from '../lib/db';
import { ah, notFound } from '../lib/errors';
import { requireChannelAccess, requireWorkspaceRole, ChannelRow } from '../lib/access';
import { postMessage } from '../lib/messageService';
import { hashToken, randomToken } from '../lib/tokens';
import { requireAuth, uid } from '../middleware/auth';
import { rateLimit } from '../middleware/rateLimit';

/**
 * Incoming webhooks let other systems (EVServe, BizBox, CI, monitoring) post into a channel:
 * curl -X POST https://connect.flutterflirt.com/hooks/<token> -H 'Content-Type: application/json' \
 * -d '{"text":"Deployment finished", "username":"CI Bot"}'
 */
export const webhookAdmin = Router();
webhookAdmin.use(requireAuth);

webhookAdmin.post('/channels/:id/webhooks', ah(async (req, res) => {
  const ch = await requireChannelAccess(uid(req), req.params.id, true);
  await requireWorkspaceRole(uid(req), ch.workspace_id, 'admin');
  const { name } = z.object({ name: z.string().min(1).max(60) }).parse(req.body);

  const token = randomToken(32);
  const hook = await one(
    `INSERT INTO incoming_webhooks (workspace_id, channel_id, name, token_hash, created_by)
     VALUES ($1,$2,$3,$4,$5) RETURNING id, name, created_at`,
    [ch.workspace_id, ch.id, name, hashToken(token), uid(req)],
  );
  res.status(201).json({ ...hook, url: `/hooks/${token}` }); // token is shown only once
}));

webhookAdmin.get('/workspaces/:wsId/webhooks', ah(async (req, res) => {
  await requireWorkspaceRole(uid(req), req.params.wsId, 'admin');
  res.json(
    await query(
      `SELECT h.id, h.name, h.channel_id, c.name AS channel_name, h.created_at FROM incoming_webhooks h
       JOIN channels c ON c.id = h.channel_id WHERE h.workspace_id = $1 ORDER BY h.created_at DESC`,
      [req.params.wsId],
    ),
  );
}));

webhookAdmin.delete('/webhooks/:id', ah(async (req, res) => {
  const h = await one(`SELECT workspace_id FROM incoming_webhooks WHERE id = $1`, [req.params.id]);
  if (!h) throw notFound();
  await requireWorkspaceRole(uid(req), h.workspace_id, 'admin');
  await query(`DELETE FROM incoming_webhooks WHERE id = $1`, [req.params.id]);
  res.status(204).end();
}));

export const webhookPublic = Router();
webhookPublic.post('/:token', rateLimit({ prefix: 'hook', windowSec: 60, max: 60 }), ah(async (req, res) => {
  const hook = await one(`SELECT * FROM incoming_webhooks WHERE token_hash = $1`, [hashToken(req.params.token)]);
  if (!hook) throw notFound('Unknown webhook');

  const b = z.object({ text: z.string().min(1).max(40000), username: z.string().max(60).optional() }).parse(req.body);
  const channel = await one<ChannelRow>(
    `SELECT id, workspace_id, name, type, is_archived FROM channels WHERE id = $1`,
    [hook.channel_id],
  );
  if (!channel || channel.is_archived) throw notFound('Channel unavailable');

  await postMessage({ channel, userId: null, botName: b.username ?? hook.name, body: b.text });
  res.json({ ok: true });
}));
