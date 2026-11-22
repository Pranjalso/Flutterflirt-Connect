"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.MESSAGE_COLUMNS = void 0;
exports.loadMessage = loadMessage;
exports.postMessage = postMessage;
const db_1 = require("./db");
const errors_1 = require("./errors");
const hub_1 = require("../realtime/hub");
const MENTION_RE = /<@([0-9a-f-]{36})>/gi; // clients encode mentions as <@user-uuid>
exports.MESSAGE_COLUMNS = `m.id, m.channel_id, m.seq, m.user_id, m.bot_name, m.parent_id, m.body,
m.mentions, m.reply_count, m.last_reply_at, m.edited_at, m.created_at,
u.full_name AS author_name, u.display_name AS author_display, u.avatar_url AS author_avatar,
COALESCE((SELECT json_agg(json_build_object('emoji', r.emoji, 'count', r.cnt, 'users', r.users))
FROM (SELECT emoji, count(*) cnt, array_agg(user_id) users FROM reactions
WHERE message_id = m.id GROUP BY emoji) r), '[]') AS reactions,
COALESCE((SELECT json_agg(json_build_object('id', f.id, 'filename', f.filename,
'mime_type', f.mime_type, 'size_bytes', f.size_bytes))
FROM files f WHERE f.message_id = m.id), '[]') AS files`;
async function loadMessage(id) {
    return (0, db_1.one)(`SELECT ${exports.MESSAGE_COLUMNS} FROM messages m LEFT JOIN users u ON u.id = m.user_id WHERE m.id = $1`, [id]);
}
async function postMessage(input) {
    const { channel, userId, body } = input;
    if (!body.trim() && !input.fileIds?.length)
        throw (0, errors_1.badRequest)('Empty message');
    const mentions = [...new Set([...body.matchAll(MENTION_RE)].map((m) => m[1].toLowerCase()))];
    const id = await (0, db_1.tx)(async (c) => {
        if (input.parentId) {
            const p = await c.query(`SELECT 1 FROM messages WHERE id = $1 AND channel_id = $2 AND parent_id IS NULL`, [
                input.parentId,
                channel.id,
            ]);
            if (!p.rowCount)
                throw (0, errors_1.badRequest)('Invalid thread parent');
        }
        // Atomically reserve the next sequence number for this channel.
        const seqRes = await c.query(`INSERT INTO channel_counters (channel_id, last_seq) VALUES ($1, 1)
       ON CONFLICT (channel_id) DO UPDATE SET last_seq = channel_counters.last_seq + 1
       RETURNING last_seq`, [channel.id]);
        const seq = seqRes.rows[0].last_seq;
        const ins = await c.query(`INSERT INTO messages (channel_id, seq, user_id, bot_name, parent_id, body, mentions)
       VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id`, [channel.id, seq, userId, input.botName ?? null, input.parentId ?? null, body, mentions]);
        const msgId = ins.rows[0].id;
        if (input.parentId) {
            await c.query(`UPDATE messages SET reply_count = reply_count + 1, last_reply_at = now() WHERE id = $1`, [
                input.parentId,
            ]);
        }
        if (input.fileIds?.length) {
            await c.query(`UPDATE files SET message_id = $1 WHERE id = ANY($2) AND uploader_id = $3
         AND workspace_id = $4 AND message_id IS NULL AND status = 'ready'`, [msgId, input.fileIds, userId, channel.workspace_id]);
        }
        // The sender has obviously read up to their own message.
        if (userId) {
            await c.query(`UPDATE channel_members SET last_read_seq = $1 WHERE channel_id = $2 AND user_id = $3`, [
                seq,
                channel.id,
                userId,
            ]);
        }
        return msgId;
    });
    const message = await loadMessage(id);
    (0, hub_1.emitToChannel)(channel.id, input.parentId ? 'thread.reply' : 'message.new', message);
    if (input.parentId) {
        const parent = await (0, db_1.one)(`SELECT id, reply_count, last_reply_at FROM messages WHERE id = $1`, [input.parentId]);
        (0, hub_1.emitToChannel)(channel.id, 'message.updated', {
            id: parent.id,
            reply_count: parent.reply_count,
            last_reply_at: parent.last_reply_at,
        });
    }
    await fanOutNotifications(channel, message, userId);
    return message;
}
/** Mentions, DMs and thread replies create notification rows + a push to the user's sockets. */
async function fanOutNotifications(channel, message, authorId) {
    const targets = new Map();
    if (channel.type === 'dm' || channel.type === 'group_dm') {
        const members = await (0, db_1.query)(`SELECT user_id FROM channel_members WHERE channel_id = $1`, [channel.id]);
        members.forEach((m) => targets.set(m.user_id, 'dm'));
    }
    if (message.parent_id) {
        const participants = await (0, db_1.query)(`SELECT DISTINCT user_id FROM messages WHERE (id = $1 OR parent_id = $1) AND user_id IS NOT NULL`, [message.parent_id]);
        participants.forEach((p) => targets.has(p.user_id) || targets.set(p.user_id, 'thread_reply'));
    }
    if (message.mentions.length) {
        // Only notify mentioned users who can actually see this channel.
        const visible = await (0, db_1.query)(channel.type === 'public'
            ? `SELECT user_id FROM workspace_members WHERE workspace_id = $1 AND user_id = ANY($2) AND deactivated_at IS NULL`
            : `SELECT user_id FROM channel_members WHERE channel_id = $1 AND user_id = ANY($2)`, [channel.type === 'public' ? channel.workspace_id : channel.id, message.mentions]);
        visible.forEach((v) => targets.set(v.user_id, 'mention'));
    }
    if (authorId)
        targets.delete(authorId);
    for (const [userId, kind] of targets) {
        const muted = await (0, db_1.one)(`SELECT notify FROM channel_members WHERE channel_id = $1 AND user_id = $2`, [channel.id, userId]);
        if (muted?.notify === 'none' || (muted?.notify === 'mentions' && kind !== 'mention'))
            continue;
        await (0, db_1.query)(`INSERT INTO notifications (user_id, workspace_id, message_id, kind) VALUES ($1,$2,$3,$4)`, [
            userId,
            channel.workspace_id,
            message.id,
            kind,
        ]);
        (0, hub_1.emitToUser)(userId, 'notification', { kind, channel_id: channel.id, message });
    }
}
