"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = require("express");
const zod_1 = require("zod");
const db_1 = require("../lib/db");
const errors_1 = require("../lib/errors");
const access_1 = require("../lib/access");
const messageService_1 = require("../lib/messageService");
const auth_1 = require("../middleware/auth");
const rateLimit_1 = require("../middleware/rateLimit");
const hub_1 = require("../realtime/hub");
const r = (0, express_1.Router)();
r.use(auth_1.requireAuth);
/**
 * History with cursor pagination on seq:
 * ?before=<seq> older page (scrolling up)
 * ?after=<seq> newer messages (catch-up after reconnect)
 */
r.get('/channels/:id/messages', (0, errors_1.ah)(async (req, res) => {
    const ch = await (0, access_1.requireChannelAccess)((0, auth_1.uid)(req), req.params.id);
    const q = zod_1.z.object({
        before: zod_1.z.coerce.number().optional(),
        after: zod_1.z.coerce.number().optional(),
        limit: zod_1.z.coerce.number().min(1).max(100).default(50),
    }).parse(req.query);
    let where = `m.channel_id = $1 AND m.parent_id IS NULL AND m.deleted_at IS NULL`;
    const params = [ch.id];
    if (q.before !== undefined) {
        params.push(q.before);
        where += ` AND m.seq < $${params.length}`;
    }
    if (q.after !== undefined) {
        params.push(q.after);
        where += ` AND m.seq > $${params.length}`;
    }
    params.push(q.limit);
    const order = q.after !== undefined ? 'ASC' : 'DESC';
    const rows = await (0, db_1.query)(`SELECT ${messageService_1.MESSAGE_COLUMNS} FROM messages m LEFT JOIN users u ON u.id = m.user_id
     WHERE ${where} ORDER BY m.seq ${order} LIMIT $${params.length}`, params);
    const messages = order === 'DESC' ? rows.reverse() : rows;
    res.json({ messages, has_more: rows.length === q.limit });
}));
r.post('/channels/:id/messages', (0, rateLimit_1.rateLimit)({ prefix: 'msg', windowSec: 10, max: 30 }), (0, errors_1.ah)(async (req, res) => {
    const ch = await (0, access_1.requireChannelAccess)((0, auth_1.uid)(req), req.params.id, true);
    const b = zod_1.z.object({
        body: zod_1.z.string().max(40000).default(''),
        parent_id: zod_1.z.string().uuid().optional(),
        file_ids: zod_1.z.array(zod_1.z.string().uuid()).max(10).optional(),
    }).parse(req.body);
    const msg = await (0, messageService_1.postMessage)({
        channel: ch,
        userId: (0, auth_1.uid)(req),
        body: b.body,
        parentId: b.parent_id,
        fileIds: b.file_ids,
    });
    res.status(201).json(msg);
}));
/** Thread view: parent + all replies. */
r.get('/messages/:id/thread', (0, errors_1.ah)(async (req, res) => {
    const parent = await (0, db_1.one)(`SELECT channel_id FROM messages WHERE id = $1 AND parent_id IS NULL`, [req.params.id]);
    if (!parent)
        throw (0, errors_1.notFound)('Thread not found');
    await (0, access_1.requireChannelAccess)((0, auth_1.uid)(req), parent.channel_id);
    const replies = await (0, db_1.query)(`SELECT ${messageService_1.MESSAGE_COLUMNS} FROM messages m LEFT JOIN users u ON u.id = m.user_id
     WHERE m.parent_id = $1 AND m.deleted_at IS NULL ORDER BY m.created_at`, [req.params.id]);
    res.json({ parent: await (0, messageService_1.loadMessage)(req.params.id), replies });
}));
async function ownMessage(userId, id, allowAdmin = false) {
    const m = await (0, db_1.one)(`SELECT m.*, c.workspace_id FROM messages m JOIN channels c ON c.id = m.channel_id WHERE m.id = $1 AND m.deleted_at IS NULL`, [id]);
    if (!m)
        throw (0, errors_1.notFound)('Message not found');
    if (m.user_id !== userId) {
        if (!allowAdmin)
            throw (0, errors_1.forbidden)('Not your message');
        await (0, access_1.requireWorkspaceRole)(userId, m.workspace_id, 'admin');
    }
    return m;
}
r.patch('/messages/:id', (0, errors_1.ah)(async (req, res) => {
    const m = await ownMessage((0, auth_1.uid)(req), req.params.id);
    const { body } = zod_1.z.object({ body: zod_1.z.string().min(1).max(40000) }).parse(req.body);
    const mentions = [...new Set([...body.matchAll(/<@([0-9a-f-]{36})>/gi)].map((x) => x[1].toLowerCase()))];
    await (0, db_1.query)(`UPDATE messages SET body = $2, mentions = $3, edited_at = now() WHERE id = $1`, [
        m.id,
        body,
        mentions,
    ]);
    const updated = await (0, messageService_1.loadMessage)(m.id);
    (0, hub_1.emitToChannel)(m.channel_id, 'message.updated', updated);
    res.json(updated);
}));
/** Soft delete (author or workspace admin). */
r.delete('/messages/:id', (0, errors_1.ah)(async (req, res) => {
    const m = await ownMessage((0, auth_1.uid)(req), req.params.id, true);
    await (0, db_1.query)(`UPDATE messages SET deleted_at = now(), body = '' WHERE id = $1`, [m.id]);
    if (m.parent_id) {
        await (0, db_1.query)(`UPDATE messages SET reply_count = GREATEST(reply_count - 1, 0) WHERE id = $1`, [m.parent_id]);
    }
    (0, hub_1.emitToChannel)(m.channel_id, 'message.deleted', { id: m.id, channel_id: m.channel_id, parent_id: m.parent_id });
    res.status(204).end();
}));
const emojiSchema = zod_1.z.object({ emoji: zod_1.z.string().min(1).max(64) });
r.post('/messages/:id/reactions', (0, errors_1.ah)(async (req, res) => {
    const m = await (0, db_1.one)(`SELECT id, channel_id FROM messages WHERE id = $1 AND deleted_at IS NULL`, [req.params.id]);
    if (!m)
        throw (0, errors_1.notFound)('Message not found');
    await (0, access_1.requireChannelAccess)((0, auth_1.uid)(req), m.channel_id, true);
    const { emoji } = emojiSchema.parse(req.body);
    await (0, db_1.query)(`INSERT INTO reactions (message_id, user_id, emoji) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING`, [
        m.id,
        (0, auth_1.uid)(req),
        emoji,
    ]);
    (0, hub_1.emitToChannel)(m.channel_id, 'reaction.added', { message_id: m.id, user_id: (0, auth_1.uid)(req), emoji });
    res.status(204).end();
}));
r.delete('/messages/:id/reactions/:emoji', (0, errors_1.ah)(async (req, res) => {
    const m = await (0, db_1.one)(`SELECT id, channel_id FROM messages WHERE id = $1`, [req.params.id]);
    if (!m)
        throw (0, errors_1.notFound)('Message not found');
    await (0, access_1.requireChannelAccess)((0, auth_1.uid)(req), m.channel_id);
    await (0, db_1.query)(`DELETE FROM reactions WHERE message_id = $1 AND user_id = $2 AND emoji = $3`, [
        m.id,
        (0, auth_1.uid)(req),
        req.params.emoji,
    ]);
    (0, hub_1.emitToChannel)(m.channel_id, 'reaction.removed', { message_id: m.id, user_id: (0, auth_1.uid)(req), emoji: req.params.emoji });
    res.status(204).end();
}));
r.post('/messages/:id/pin', (0, errors_1.ah)(async (req, res) => {
    const m = await (0, db_1.one)(`SELECT id, channel_id FROM messages WHERE id = $1 AND deleted_at IS NULL`, [req.params.id]);
    if (!m)
        throw (0, errors_1.notFound)('Message not found');
    await (0, access_1.requireChannelAccess)((0, auth_1.uid)(req), m.channel_id, true);
    await (0, db_1.query)(`INSERT INTO pins (channel_id, message_id, pinned_by) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING`, [
        m.channel_id,
        m.id,
        (0, auth_1.uid)(req),
    ]);
    (0, hub_1.emitToChannel)(m.channel_id, 'pin.added', { channel_id: m.channel_id, message_id: m.id });
    res.status(204).end();
}));
r.delete('/messages/:id/pin', (0, errors_1.ah)(async (req, res) => {
    const m = await (0, db_1.one)(`SELECT id, channel_id FROM messages WHERE id = $1`, [req.params.id]);
    if (!m)
        throw (0, errors_1.notFound)('Message not found');
    await (0, access_1.requireChannelAccess)((0, auth_1.uid)(req), m.channel_id, true);
    await (0, db_1.query)(`DELETE FROM pins WHERE channel_id = $1 AND message_id = $2`, [m.channel_id, m.id]);
    (0, hub_1.emitToChannel)(m.channel_id, 'pin.removed', { channel_id: m.channel_id, message_id: m.id });
    res.status(204).end();
}));
r.get('/channels/:id/pins', (0, errors_1.ah)(async (req, res) => {
    const ch = await (0, access_1.requireChannelAccess)((0, auth_1.uid)(req), req.params.id);
    res.json(await (0, db_1.query)(`SELECT ${messageService_1.MESSAGE_COLUMNS} FROM pins p JOIN messages m ON m.id = p.message_id LEFT JOIN users u ON u.id = m.user_id
       WHERE p.channel_id = $1 AND m.deleted_at IS NULL ORDER BY p.created_at DESC`, [ch.id]));
}));
exports.default = r;
