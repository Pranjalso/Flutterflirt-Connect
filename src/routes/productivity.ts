import { Router } from 'express';
import { z } from 'zod';
import { one, query } from '../lib/db';
import { ah, notFound } from '../lib/errors';
import { requireChannelAccess, requireWorkspaceRole } from '../lib/access';
import { MESSAGE_COLUMNS } from '../lib/messageService';
import { requireAuth, uid } from '../middleware/auth';
import { emitToChannel } from '../realtime/hub';

const r = Router();
r.use(requireAuth);

// ---------- Saved Messages / Bookmarks ----------
r.get('/workspaces/:wsId/saved', ah(async (req, res) => {
  await requireWorkspaceRole(uid(req), req.params.wsId);
  const rows = await query(
    `SELECT ${MESSAGE_COLUMNS}, s.note, s.created_at AS saved_at
     FROM saved_messages s
     JOIN messages m ON m.id = s.message_id
     LEFT JOIN users u ON u.id = m.user_id
     WHERE s.user_id = $1 AND s.workspace_id = $2 AND m.deleted_at IS NULL
     ORDER BY s.created_at DESC`,
    [uid(req), req.params.wsId],
  );
  res.json(rows);
}));

r.post('/messages/:id/save', ah(async (req, res) => {
  const m = await one(
    `SELECT m.id, m.channel_id, c.workspace_id FROM messages m JOIN channels c ON c.id = m.channel_id WHERE m.id = $1 AND m.deleted_at IS NULL`,
    [req.params.id],
  );
  if (!m) throw notFound('Message not found');
  await requireChannelAccess(uid(req), m.channel_id);
  const { note } = z.object({ note: z.string().max(500).optional() }).parse(req.body ?? {});
  await query(
    `INSERT INTO saved_messages (user_id, message_id, workspace_id, note) VALUES ($1,$2,$3,$4)
     ON CONFLICT (user_id, message_id) DO UPDATE SET note = COALESCE($4, saved_messages.note)`,
    [uid(req), m.id, m.workspace_id, note ?? null],
  );
  res.status(204).end();
}));

r.delete('/messages/:id/save', ah(async (req, res) => {
  await query(`DELETE FROM saved_messages WHERE user_id = $1 AND message_id = $2`, [uid(req), req.params.id]);
  res.status(204).end();
}));

// ---------- Starred Channels ----------
r.get('/workspaces/:wsId/starred', ah(async (req, res) => {
  await requireWorkspaceRole(uid(req), req.params.wsId);
  const rows = await query<{ channel_id: string }>(
    `SELECT sc.channel_id FROM starred_channels sc JOIN channels c ON c.id = sc.channel_id
     WHERE sc.user_id = $1 AND c.workspace_id = $2`,
    [uid(req), req.params.wsId],
  );
  res.json(rows.map((x) => x.channel_id));
}));

r.post('/channels/:id/star', ah(async (req, res) => {
  await requireChannelAccess(uid(req), req.params.id);
  await query(`INSERT INTO starred_channels (user_id, channel_id) VALUES ($1,$2) ON CONFLICT DO NOTHING`, [
    uid(req),
    req.params.id,
  ]);
  res.status(204).end();
}));

r.delete('/channels/:id/star', ah(async (req, res) => {
  await query(`DELETE FROM starred_channels WHERE user_id = $1 AND channel_id = $2`, [uid(req), req.params.id]);
  res.status(204).end();
}));

// ---------- Scheduled Messages ----------
r.get('/workspaces/:wsId/scheduled', ah(async (req, res) => {
  await requireWorkspaceRole(uid(req), req.params.wsId);
  res.json(
    await query(
      `SELECT s.*, c.name AS channel_name FROM scheduled_messages s
       JOIN channels c ON c.id = s.channel_id
       WHERE s.user_id = $1 AND s.workspace_id = $2 AND s.status = 'pending'
       ORDER BY s.send_at ASC`,
      [uid(req), req.params.wsId],
    ),
  );
}));

r.post('/channels/:id/schedule', ah(async (req, res) => {
  const ch = await requireChannelAccess(uid(req), req.params.id, true);
  const b = z.object({ body: z.string().min(1).max(40000), send_at: z.string().datetime() }).parse(req.body);
  const row = await one(
    `INSERT INTO scheduled_messages (workspace_id, channel_id, user_id, body, send_at)
     VALUES ($1,$2,$3,$4,$5) RETURNING *`,
    [ch.workspace_id, ch.id, uid(req), b.body, b.send_at],
  );
  res.status(201).json(row);
}));

r.delete('/scheduled/:id', ah(async (req, res) => {
  await query(`UPDATE scheduled_messages SET status = 'cancelled' WHERE id = $1 AND user_id = $2`, [
    req.params.id,
    uid(req),
  ]);
  res.status(204).end();
}));

// ---------- Custom Emojis ----------
r.get('/workspaces/:wsId/emojis', ah(async (req, res) => {
  await requireWorkspaceRole(uid(req), req.params.wsId);
  res.json(await query(`SELECT * FROM custom_emojis WHERE workspace_id = $1 ORDER BY name`, [req.params.wsId]));
}));

r.post('/workspaces/:wsId/emojis', ah(async (req, res) => {
  await requireWorkspaceRole(uid(req), req.params.wsId, 'member');
  const b = z.object({
    name: z.string().min(2).max(32).regex(/^[a-z0-9_]+$/),
    image_url: z.string().url(),
  }).parse(req.body);
  const row = await one(
    `INSERT INTO custom_emojis (workspace_id, name, image_url, created_by) VALUES ($1,$2,$3,$4) RETURNING *`,
    [req.params.wsId, b.name, b.image_url, uid(req)],
  );
  res.status(201).json(row);
}));

// ---------- Polls ----------
r.get('/channels/:id/polls', ah(async (req, res) => {
  await requireChannelAccess(uid(req), req.params.id);
  const polls = await query(`SELECT * FROM polls WHERE channel_id = $1 ORDER BY created_at DESC LIMIT 20`, [
    req.params.id,
  ]);
  const withVotes = await Promise.all(
    polls.map(async (p) => {
      const votes = await query<{ option_index: number; count: number }>(
        `SELECT option_index, count(*)::int AS count FROM poll_votes WHERE poll_id = $1 GROUP BY option_index`,
        [p.id],
      );
      const myVote = await one<{ option_index: number }>(
        `SELECT option_index FROM poll_votes WHERE poll_id = $1 AND user_id = $2`,
        [p.id, uid(req)],
      );
      return { ...p, votes, my_vote: myVote?.option_index ?? null };
    }),
  );
  res.json(withVotes);
}));

r.post('/channels/:id/polls', ah(async (req, res) => {
  const ch = await requireChannelAccess(uid(req), req.params.id, true);
  const b = z.object({
    question: z.string().min(1).max(300),
    options: z.array(z.string().min(1).max(100)).min(2).max(10),
  }).parse(req.body);
  const poll = await one(
    `INSERT INTO polls (workspace_id, channel_id, question, options, created_by) VALUES ($1,$2,$3,$4,$5) RETURNING *`,
    [ch.workspace_id, ch.id, b.question, JSON.stringify(b.options), uid(req)],
  );
  emitToChannel(ch.id, 'poll.created', poll);
  res.status(201).json(poll);
}));

r.post('/polls/:id/vote', ah(async (req, res) => {
  const p = await one(`SELECT * FROM polls WHERE id = $1`, [req.params.id]);
  if (!p) throw notFound('Poll not found');
  await requireChannelAccess(uid(req), p.channel_id);
  const { option_index } = z.object({ option_index: z.number().int().min(0) }).parse(req.body);
  await query(
    `INSERT INTO poll_votes (poll_id, user_id, option_index) VALUES ($1,$2,$3)
     ON CONFLICT (poll_id, user_id) DO UPDATE SET option_index = $3`,
    [p.id, uid(req), option_index],
  );
  emitToChannel(p.channel_id, 'poll.voted', { poll_id: p.id });
  res.status(204).end();
}));

// ---------- Mark All Notifications Read ----------
r.post('/workspaces/:wsId/notifications/read-all', ah(async (req, res) => {
  await requireWorkspaceRole(uid(req), req.params.wsId);
  await query(
    `UPDATE notifications SET read_at = now() WHERE user_id = $1 AND workspace_id = $2 AND read_at IS NULL`,
    [uid(req), req.params.wsId],
  );
  res.status(204).end();
}));

export default r;
