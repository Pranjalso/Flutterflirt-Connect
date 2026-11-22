import { Router } from 'express';
import { z } from 'zod';
import { one, query } from '../lib/db';
import { ah, forbidden, notFound } from '../lib/errors';
import { requireChannelAccess, requireWorkspaceRole } from '../lib/access';
import { loadMessage, MESSAGE_COLUMNS, postMessage } from '../lib/messageService';
import { requireAuth, uid } from '../middleware/auth';
import { rateLimit } from '../middleware/rateLimit';
import { emitToChannel } from '../realtime/hub';

const r = Router();
r.use(requireAuth);

/**
 * History with cursor pagination on seq:
 * ?before=<seq> older page (scrolling up)
 * ?after=<seq> newer messages (catch-up after reconnect)
 */
r.get('/channels/:id/messages', ah(async (req, res) => {
  const ch = await requireChannelAccess(uid(req), req.params.id);
  const q = z.object({
    before: z.coerce.number().optional(),
    after: z.coerce.number().optional(),
    limit: z.coerce.number().min(1).max(100).default(50),
  }).parse(req.query);

  let where = `m.channel_id = $1 AND m.parent_id IS NULL AND m.deleted_at IS NULL`;
  const params: unknown[] = [ch.id];
  if (q.before !== undefined) { params.push(q.before); where += ` AND m.seq < $${params.length}`; }
  if (q.after !== undefined) { params.push(q.after); where += ` AND m.seq > $${params.length}`; }
  params.push(q.limit);

  const order = q.after !== undefined ? 'ASC' : 'DESC';
  const rows = await query(
    `SELECT ${MESSAGE_COLUMNS} FROM messages m LEFT JOIN users u ON u.id = m.user_id
     WHERE ${where} ORDER BY m.seq ${order} LIMIT $${params.length}`,
    params,
  );
  const messages = order === 'DESC' ? rows.reverse() : rows;
  res.json({ messages, has_more: rows.length === q.limit });
}));

r.post(
  '/channels/:id/messages',
  rateLimit({ prefix: 'msg', windowSec: 10, max: 30 }),
  ah(async (req, res) => {
    const ch = await requireChannelAccess(uid(req), req.params.id, true);
    const b = z.object({
      body: z.string().max(40000).default(''),
      parent_id: z.string().uuid().optional(),
      file_ids: z.array(z.string().uuid()).max(10).optional(),
    }).parse(req.body);

    const msg = await postMessage({
      channel: ch,
      userId: uid(req),
      body: b.body,
      parentId: b.parent_id,
      fileIds: b.file_ids,
    });
    res.status(201).json(msg);
  }),
);

/** Thread view: parent + all replies. */
r.get('/messages/:id/thread', ah(async (req, res) => {
  const parent = await one(
    `SELECT channel_id FROM messages WHERE id = $1 AND parent_id IS NULL`,
    [req.params.id],
  );
  if (!parent) throw notFound('Thread not found');
  await requireChannelAccess(uid(req), parent.channel_id);

  const replies = await query(
    `SELECT ${MESSAGE_COLUMNS} FROM messages m LEFT JOIN users u ON u.id = m.user_id
     WHERE m.parent_id = $1 AND m.deleted_at IS NULL ORDER BY m.created_at`,
    [req.params.id],
  );
  res.json({ parent: await loadMessage(req.params.id), replies });
}));

async function ownMessage(userId: string, id: string, allowAdmin = false) {
  const m = await one(
    `SELECT m.*, c.workspace_id FROM messages m JOIN channels c ON c.id = m.channel_id WHERE m.id = $1 AND m.deleted_at IS NULL`,
    [id],
  );
  if (!m) throw notFound('Message not found');
  if (m.user_id !== userId) {
    if (!allowAdmin) throw forbidden('Not your message');
    await requireWorkspaceRole(userId, m.workspace_id, 'admin');
  }
  return m;
}

r.patch('/messages/:id', ah(async (req, res) => {
  const m = await ownMessage(uid(req), req.params.id);
  const { body } = z.object({ body: z.string().min(1).max(40000) }).parse(req.body);
  const mentions = [...new Set([...body.matchAll(/<@([0-9a-f-]{36})>/gi)].map((x) => x[1].toLowerCase()))];

  await query(`UPDATE messages SET body = $2, mentions = $3, edited_at = now() WHERE id = $1`, [
    m.id,
    body,
    mentions,
  ]);
  const updated = await loadMessage(m.id);
  emitToChannel(m.channel_id, 'message.updated', updated);
  res.json(updated);
}));

/** Soft delete (author or workspace admin). */
r.delete('/messages/:id', ah(async (req, res) => {
  const m = await ownMessage(uid(req), req.params.id, true);
  await query(`UPDATE messages SET deleted_at = now(), body = '' WHERE id = $1`, [m.id]);
  if (m.parent_id) {
    await query(`UPDATE messages SET reply_count = GREATEST(reply_count - 1, 0) WHERE id = $1`, [m.parent_id]);
  }
  emitToChannel(m.channel_id, 'message.deleted', { id: m.id, channel_id: m.channel_id, parent_id: m.parent_id });
  res.status(204).end();
}));

const emojiSchema = z.object({ emoji: z.string().min(1).max(64) });

r.post('/messages/:id/reactions', ah(async (req, res) => {
  const m = await one(`SELECT id, channel_id FROM messages WHERE id = $1 AND deleted_at IS NULL`, [req.params.id]);
  if (!m) throw notFound('Message not found');
  await requireChannelAccess(uid(req), m.channel_id, true);
  const { emoji } = emojiSchema.parse(req.body);

  await query(`INSERT INTO reactions (message_id, user_id, emoji) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING`, [
    m.id,
    uid(req),
    emoji,
  ]);
  emitToChannel(m.channel_id, 'reaction.added', { message_id: m.id, user_id: uid(req), emoji });
  res.status(204).end();
}));

r.delete('/messages/:id/reactions/:emoji', ah(async (req, res) => {
  const m = await one(`SELECT id, channel_id FROM messages WHERE id = $1`, [req.params.id]);
  if (!m) throw notFound('Message not found');
  await requireChannelAccess(uid(req), m.channel_id);

  await query(`DELETE FROM reactions WHERE message_id = $1 AND user_id = $2 AND emoji = $3`, [
    m.id,
    uid(req),
    req.params.emoji,
  ]);
  emitToChannel(m.channel_id, 'reaction.removed', { message_id: m.id, user_id: uid(req), emoji: req.params.emoji });
  res.status(204).end();
}));

r.post('/messages/:id/pin', ah(async (req, res) => {
  const m = await one(`SELECT id, channel_id FROM messages WHERE id = $1 AND deleted_at IS NULL`, [req.params.id]);
  if (!m) throw notFound('Message not found');
  await requireChannelAccess(uid(req), m.channel_id, true);

  await query(`INSERT INTO pins (channel_id, message_id, pinned_by) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING`, [
    m.channel_id,
    m.id,
    uid(req),
  ]);
  emitToChannel(m.channel_id, 'pin.added', { channel_id: m.channel_id, message_id: m.id });
  res.status(204).end();
}));

r.delete('/messages/:id/pin', ah(async (req, res) => {
  const m = await one(`SELECT id, channel_id FROM messages WHERE id = $1`, [req.params.id]);
  if (!m) throw notFound('Message not found');
  await requireChannelAccess(uid(req), m.channel_id, true);

  await query(`DELETE FROM pins WHERE channel_id = $1 AND message_id = $2`, [m.channel_id, m.id]);
  emitToChannel(m.channel_id, 'pin.removed', { channel_id: m.channel_id, message_id: m.id });
  res.status(204).end();
}));

r.get('/channels/:id/pins', ah(async (req, res) => {
  const ch = await requireChannelAccess(uid(req), req.params.id);
  res.json(
    await query(
      `SELECT ${MESSAGE_COLUMNS} FROM pins p JOIN messages m ON m.id = p.message_id LEFT JOIN users u ON u.id = m.user_id
       WHERE p.channel_id = $1 AND m.deleted_at IS NULL ORDER BY p.created_at DESC`,
      [ch.id],
    ),
  );
}));

export default r;
