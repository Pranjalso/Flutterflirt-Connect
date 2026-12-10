import { Router } from 'express';
import { AccessToken } from 'livekit-server-sdk';
import { z } from 'zod';
import { one, query } from '../lib/db';
import { ah, notFound } from '../lib/errors';
import { requireChannelAccess, requireWorkspaceRole } from '../lib/access';
import { requireAuth, uid } from '../middleware/auth';
import { emitToChannel } from '../realtime/hub';

const r = Router();
r.use(requireAuth);

// ---------- Canvas (Collaborative Documents) ----------
r.get('/workspaces/:wsId/canvases', ah(async (req, res) => {
  await requireWorkspaceRole(uid(req), req.params.wsId);
  res.json(
    await query(
      `SELECT c.*, u.full_name AS author_name FROM canvases c
       LEFT JOIN users u ON u.id = c.created_by
       WHERE c.workspace_id = $1 ORDER BY c.updated_at DESC`,
      [req.params.wsId],
    ),
  );
}));

r.post('/workspaces/:wsId/canvases', ah(async (req, res) => {
  await requireWorkspaceRole(uid(req), req.params.wsId, 'member');
  const b = z.object({
    title: z.string().min(1).max(200),
    content: z.string().max(200000).default(''),
    channel_id: z.string().uuid().optional(),
  }).parse(req.body);
  const row = await one(
    `INSERT INTO canvases (workspace_id, channel_id, title, content, created_by, updated_by)
     VALUES ($1,$2,$3,$4,$5,$5) RETURNING *`,
    [req.params.wsId, b.channel_id ?? null, b.title, b.content, uid(req)],
  );
  res.status(201).json(row);
}));

r.patch('/canvases/:id', ah(async (req, res) => {
  const c = await one(`SELECT * FROM canvases WHERE id = $1`, [req.params.id]);
  if (!c) throw notFound('Canvas not found');
  await requireWorkspaceRole(uid(req), c.workspace_id, 'member');
  const b = z.object({
    title: z.string().min(1).max(200).optional(),
    content: z.string().max(200000).optional(),
  }).parse(req.body);
  const updated = await one(
    `UPDATE canvases SET title = COALESCE($2, title), content = COALESCE($3, content),
     updated_by = $4, updated_at = now() WHERE id = $1 RETURNING *`,
    [c.id, b.title ?? null, b.content ?? null, uid(req)],
  );
  if (c.channel_id) emitToChannel(c.channel_id, 'canvas.updated', updated);
  res.json(updated);
}));

r.delete('/canvases/:id', ah(async (req, res) => {
  const c = await one(`SELECT * FROM canvases WHERE id = $1`, [req.params.id]);
  if (!c) throw notFound('Canvas not found');
  await requireWorkspaceRole(uid(req), c.workspace_id, 'member');
  await query(`DELETE FROM canvases WHERE id = $1`, [c.id]);
  res.status(204).end();
}));

// ---------- Tasks & Lists ----------
r.get('/workspaces/:wsId/lists', ah(async (req, res) => {
  await requireWorkspaceRole(uid(req), req.params.wsId);
  res.json(
    await query(
      `SELECT l.*, (SELECT count(*)::int FROM tasks t WHERE t.list_id = l.id) AS task_count
       FROM task_lists l WHERE l.workspace_id = $1 ORDER BY l.created_at DESC`,
      [req.params.wsId],
    ),
  );
}));

r.post('/workspaces/:wsId/lists', ah(async (req, res) => {
  await requireWorkspaceRole(uid(req), req.params.wsId, 'member');
  const b = z.object({ title: z.string().min(1).max(150), description: z.string().max(500).optional() }).parse(req.body);
  const row = await one(
    `INSERT INTO task_lists (workspace_id, title, description, created_by) VALUES ($1,$2,$3,$4) RETURNING *`,
    [req.params.wsId, b.title, b.description ?? null, uid(req)],
  );
  res.status(201).json(row);
}));

r.get('/lists/:id/tasks', ah(async (req, res) => {
  const l = await one(`SELECT * FROM task_lists WHERE id = $1`, [req.params.id]);
  if (!l) throw notFound('List not found');
  await requireWorkspaceRole(uid(req), l.workspace_id);
  res.json(
    await query(
      `SELECT t.*, u.full_name AS assignee_name FROM tasks t
       LEFT JOIN users u ON u.id = t.assignee_id
       WHERE t.list_id = $1 ORDER BY t.created_at DESC`,
      [l.id],
    ),
  );
}));

r.post('/lists/:id/tasks', ah(async (req, res) => {
  const l = await one(`SELECT * FROM task_lists WHERE id = $1`, [req.params.id]);
  if (!l) throw notFound('List not found');
  await requireWorkspaceRole(uid(req), l.workspace_id, 'member');
  const b = z.object({
    title: z.string().min(1).max(200),
    description: z.string().max(2000).optional(),
    priority: z.enum(['low', 'medium', 'high', 'urgent']).default('medium'),
    assignee_id: z.string().uuid().optional(),
    due_date: z.string().datetime().optional(),
  }).parse(req.body);
  const row = await one(
    `INSERT INTO tasks (list_id, workspace_id, title, description, priority, assignee_id, due_date, created_by)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING *`,
    [l.id, l.workspace_id, b.title, b.description ?? null, b.priority, b.assignee_id ?? null, b.due_date ?? null, uid(req)],
  );
  res.status(201).json(row);
}));

r.patch('/tasks/:id', ah(async (req, res) => {
  const t = await one(`SELECT * FROM tasks WHERE id = $1`, [req.params.id]);
  if (!t) throw notFound('Task not found');
  await requireWorkspaceRole(uid(req), t.workspace_id, 'member');
  const b = z.object({
    title: z.string().min(1).max(200).optional(),
    status: z.enum(['todo', 'in_progress', 'done']).optional(),
    priority: z.enum(['low', 'medium', 'high', 'urgent']).optional(),
  }).parse(req.body);
  const updated = await one(
    `UPDATE tasks SET title = COALESCE($2, title), status = COALESCE($3, status),
     priority = COALESCE($4, priority), updated_at = now() WHERE id = $1 RETURNING *`,
    [t.id, b.title ?? null, b.status ?? null, b.priority ?? null],
  );
  res.json(updated);
}));

r.delete('/tasks/:id', ah(async (req, res) => {
  const t = await one(`SELECT * FROM tasks WHERE id = $1`, [req.params.id]);
  if (!t) throw notFound('Task not found');
  await requireWorkspaceRole(uid(req), t.workspace_id, 'member');
  await query(`DELETE FROM tasks WHERE id = $1`, [t.id]);
  res.status(204).end();
}));

// ---------- Workflows ----------
r.get('/workspaces/:wsId/workflows', ah(async (req, res) => {
  await requireWorkspaceRole(uid(req), req.params.wsId);
  res.json(await query(`SELECT * FROM workflows WHERE workspace_id = $1 ORDER BY created_at DESC`, [req.params.wsId]));
}));

r.post('/workspaces/:wsId/workflows', ah(async (req, res) => {
  await requireWorkspaceRole(uid(req), req.params.wsId, 'admin');
  const b = z.object({
    name: z.string().min(1).max(120),
    trigger_type: z.enum(['member_joined', 'message_keyword', 'scheduled', 'webhook']),
    action_type: z.enum(['post_message', 'send_dm', 'create_task']),
    trigger_config: z.record(z.any()).default({}),
    action_config: z.record(z.any()).default({}),
  }).parse(req.body);
  const row = await one(
    `INSERT INTO workflows (workspace_id, name, trigger_type, trigger_config, action_type, action_config, created_by)
     VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING *`,
    [req.params.wsId, b.name, b.trigger_type, b.trigger_config, b.action_type, b.action_config, uid(req)],
  );
  res.status(201).json(row);
}));

r.post('/workflows/:id/run', ah(async (req, res) => {
  const w = await one(`SELECT * FROM workflows WHERE id = $1`, [req.params.id]);
  if (!w) throw notFound('Workflow not found');
  await requireWorkspaceRole(uid(req), w.workspace_id, 'member');
  const run = await one(
    `INSERT INTO workflow_runs (workflow_id, status, output) VALUES ($1, 'success', $2) RETURNING *`,
    [w.id, { triggered_by: uid(req), note: 'Executed manually' }],
  );
  res.json(run);
}));

r.delete('/workflows/:id', ah(async (req, res) => {
  const w = await one(`SELECT * FROM workflows WHERE id = $1`, [req.params.id]);
  if (!w) throw notFound('Workflow not found');
  await requireWorkspaceRole(uid(req), w.workspace_id, 'admin');
  await query(`DELETE FROM workflows WHERE id = $1`, [w.id]);
  res.status(204).end();
}));

// ---------- Huddles (Audio / Video) ----------
r.get('/channels/:id/huddle', ah(async (req, res) => {
  await requireChannelAccess(uid(req), req.params.id);
  const active = await one(
    `SELECT h.*, u.full_name AS started_by_name FROM huddles h
     LEFT JOIN users u ON u.id = h.started_by
     WHERE h.channel_id = $1 AND h.is_active = true ORDER BY h.started_at DESC LIMIT 1`,
    [req.params.id],
  );
  res.json(active || null);
}));

r.post('/channels/:id/huddle/start', ah(async (req, res) => {
  const ch = await requireChannelAccess(uid(req), req.params.id, true);
  const existing = await one(`SELECT * FROM huddles WHERE channel_id = $1 AND is_active = true`, [ch.id]);
  if (existing) return res.json(existing);
  const huddle = await one(
    `INSERT INTO huddles (workspace_id, channel_id, started_by) VALUES ($1,$2,$3) RETURNING *`,
    [ch.workspace_id, ch.id, uid(req)],
  );
  emitToChannel(ch.id, 'huddle.started', huddle);
  const starter = await one<{ full_name: string }>(`SELECT full_name FROM users WHERE id = $1`, [uid(req)]);
  emitToChannel(ch.id, 'huddle.invite', {
    channel_id: ch.id,
    channel_name: ch.name || 'Direct Message',
    started_by: uid(req),
    started_by_name: starter?.full_name || 'Someone',
  });
  res.status(201).json(huddle);
}));

r.post('/channels/:id/huddle/end', ah(async (req, res) => {
  const ch = await requireChannelAccess(uid(req), req.params.id);
  await query(`UPDATE huddles SET is_active = false, ended_at = now() WHERE channel_id = $1 AND is_active = true`, [
    ch.id,
  ]);
  emitToChannel(ch.id, 'huddle.ended', { channel_id: ch.id });
  res.status(204).end();
}));

r.post('/channels/:id/huddle/token', ah(async (req, res) => {
  const ch = await requireChannelAccess(uid(req), req.params.id);
  const apiKey = process.env.LIVEKIT_API_KEY;
  const apiSecret = process.env.LIVEKIT_API_SECRET;
  const url = process.env.LIVEKIT_URL;
  if (!apiKey || !apiSecret || !url) {
    return res.status(503).json({ error: 'LiveKit is not configured on server' });
  }
  const user = await one<{ full_name: string }>(`SELECT full_name FROM users WHERE id = $1`, [uid(req)]);
  const at = new AccessToken(apiKey, apiSecret, {
    identity: uid(req),
    name: user?.full_name || 'Member',
    ttl: '6h',
  });
  at.addGrant({
    roomJoin: true,
    room: `huddle-${ch.id}`,
    canPublish: true,
    canSubscribe: true,
  });
  const token = await at.toJwt();
  res.json({ token, url });
}));

export default r;
