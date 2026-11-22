"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = require("express");
const zod_1 = require("zod");
const db_1 = require("../lib/db");
const errors_1 = require("../lib/errors");
const access_1 = require("../lib/access");
const auth_1 = require("../middleware/auth");
const hub_1 = require("../realtime/hub");
const r = (0, express_1.Router)();
r.use(auth_1.requireAuth);
const channelName = zod_1.z.string().min(1).max(80).regex(/^[a-z0-9][a-z0-9-_]*$/, 'lowercase letters, numbers, - and _ only');
/** Sidebar: my channels + DMs with unread counts. */
r.get('/workspaces/:wsId/channels', (0, errors_1.ah)(async (req, res) => {
    await (0, access_1.requireWorkspaceRole)((0, auth_1.uid)(req), req.params.wsId);
    const rows = await (0, db_1.query)(`SELECT c.id, c.name, c.topic, c.type, c.is_archived, cm.notify,
            COALESCE(cc.last_seq, 0) - cm.last_read_seq AS unread,
            (SELECT count(*) FROM notifications n JOIN messages m ON m.id = n.message_id
             WHERE n.user_id = $2 AND n.read_at IS NULL AND m.channel_id = c.id)::int AS mention_count,
            CASE WHEN c.type IN ('dm','group_dm') THEN
              (SELECT json_agg(json_build_object('id', u.id, 'full_name', u.full_name, 'avatar_url', u.avatar_url))
               FROM channel_members x JOIN users u ON u.id = x.user_id WHERE x.channel_id = c.id AND x.user_id <> $2)
            END AS dm_users
     FROM channels c
     JOIN channel_members cm ON cm.channel_id = c.id AND cm.user_id = $2
     LEFT JOIN channel_counters cc ON cc.channel_id = c.id
     WHERE c.workspace_id = $1
     ORDER BY c.type, c.name NULLS LAST`, [req.params.wsId, (0, auth_1.uid)(req)]);
    res.json(rows);
}));
/** Browse public channels the user hasn't joined. */
r.get('/workspaces/:wsId/channels/browse', (0, errors_1.ah)(async (req, res) => {
    await (0, access_1.requireWorkspaceRole)((0, auth_1.uid)(req), req.params.wsId);
    res.json(await (0, db_1.query)(`SELECT c.id, c.name, c.topic, c.purpose,
              (SELECT count(*) FROM channel_members x WHERE x.channel_id = c.id)::int AS member_count,
              EXISTS (SELECT 1 FROM channel_members x WHERE x.channel_id = c.id AND x.user_id = $2) AS joined
       FROM channels c WHERE c.workspace_id = $1 AND c.type = 'public' AND NOT c.is_archived ORDER BY c.name`, [req.params.wsId, (0, auth_1.uid)(req)]));
}));
r.post('/workspaces/:wsId/channels', (0, errors_1.ah)(async (req, res) => {
    const role = await (0, access_1.requireWorkspaceRole)((0, auth_1.uid)(req), req.params.wsId, 'member');
    const b = zod_1.z.object({
        name: channelName,
        type: zod_1.z.enum(['public', 'private']).default('public'),
        topic: zod_1.z.string().max(250).optional(),
        purpose: zod_1.z.string().max(250).optional(),
        member_ids: zod_1.z.array(zod_1.z.string().uuid()).max(500).default([]),
    }).parse(req.body);
    if (role === 'guest')
        throw (0, errors_1.forbidden)('Guests cannot create channels');
    const ch = await (0, db_1.tx)(async (c) => {
        const created = (await c.query(`INSERT INTO channels (workspace_id, name, type, topic, purpose, created_by) VALUES ($1,$2,$3,$4,$5,$6)
         RETURNING *`, [req.params.wsId, b.name, b.type, b.topic ?? null, b.purpose ?? null, (0, auth_1.uid)(req)])).rows[0];
        const members = [...new Set([(0, auth_1.uid)(req), ...b.member_ids])];
        await c.query(`INSERT INTO channel_members (channel_id, user_id)
       SELECT $1, wm.user_id FROM workspace_members wm
       WHERE wm.workspace_id = $2 AND wm.user_id = ANY($3) AND wm.deactivated_at IS NULL`, [created.id, req.params.wsId, members]);
        return { ...created, members };
    });
    ch.members.forEach((m) => (0, hub_1.joinUserToChannel)(m, ch.id));
    if (ch.type === 'public')
        (0, hub_1.emitToWorkspace)(req.params.wsId, 'channel.created', ch);
    else
        ch.members.forEach((m) => (0, hub_1.emitToUser)(m, 'channel.created', ch));
    res.status(201).json(ch);
}));
/** Open (or reuse) a DM / group DM with up to 8 people. */
r.post('/workspaces/:wsId/dms', (0, errors_1.ah)(async (req, res) => {
    await (0, access_1.requireWorkspaceRole)((0, auth_1.uid)(req), req.params.wsId);
    const { user_ids } = zod_1.z.object({ user_ids: zod_1.z.array(zod_1.z.string().uuid()).min(1).max(8) }).parse(req.body);
    const all = [...new Set([(0, auth_1.uid)(req), ...user_ids])].sort();
    const valid = await (0, db_1.query)(`SELECT user_id FROM workspace_members WHERE workspace_id = $1 AND user_id = ANY($2) AND deactivated_at IS NULL`, [req.params.wsId, all]);
    if (valid.length !== all.length)
        throw (0, errors_1.badRequest)('Some users are not in this workspace');
    const dmKey = all.join(':');
    const existing = await (0, db_1.one)(`SELECT * FROM channels WHERE workspace_id = $1 AND dm_key = $2`, [
        req.params.wsId,
        dmKey,
    ]);
    if (existing)
        return res.json(existing);
    const ch = await (0, db_1.tx)(async (c) => {
        const created = (await c.query(`INSERT INTO channels (workspace_id, type, dm_key, created_by) VALUES ($1,$2,$3,$4) RETURNING *`, [req.params.wsId, all.length === 2 ? 'dm' : 'group_dm', dmKey, (0, auth_1.uid)(req)])).rows[0];
        for (const u of all) {
            await c.query(`INSERT INTO channel_members (channel_id, user_id) VALUES ($1,$2)`, [created.id, u]);
        }
        return created;
    });
    all.forEach((u) => {
        (0, hub_1.joinUserToChannel)(u, ch.id);
        (0, hub_1.emitToUser)(u, 'channel.created', ch);
    });
    res.status(201).json(ch);
}));
r.get('/channels/:id', (0, errors_1.ah)(async (req, res) => {
    const ch = await (0, access_1.requireChannelAccess)((0, auth_1.uid)(req), req.params.id);
    const full = await (0, db_1.one)(`SELECT c.*, (SELECT count(*) FROM channel_members x WHERE x.channel_id = c.id)::int AS member_count
     FROM channels c WHERE c.id = $1`, [ch.id]);
    res.json(full);
}));
r.patch('/channels/:id', (0, errors_1.ah)(async (req, res) => {
    const ch = await (0, access_1.requireChannelAccess)((0, auth_1.uid)(req), req.params.id, true);
    const b = zod_1.z.object({
        name: channelName.optional(),
        topic: zod_1.z.string().max(250).nullable().optional(),
        purpose: zod_1.z.string().max(250).nullable().optional(),
    }).parse(req.body);
    if (b.name && (ch.type === 'dm' || ch.type === 'group_dm'))
        throw (0, errors_1.badRequest)('DMs cannot be renamed');
    const updated = await (0, db_1.one)(`UPDATE channels SET name = COALESCE($2, name),
     topic = CASE WHEN $3::boolean THEN $4 ELSE topic END,
     purpose = CASE WHEN $5::boolean THEN $6 ELSE purpose END
     WHERE id = $1 RETURNING *`, [ch.id, b.name ?? null, 'topic' in b, b.topic ?? null, 'purpose' in b, b.purpose ?? null]);
    (0, hub_1.emitToChannel)(ch.id, 'channel.updated', updated);
    res.json(updated);
}));
r.post('/channels/:id/archive', (0, errors_1.ah)(async (req, res) => {
    const ch = await (0, access_1.requireChannelAccess)((0, auth_1.uid)(req), req.params.id);
    await (0, access_1.requireWorkspaceRole)((0, auth_1.uid)(req), ch.workspace_id, 'admin');
    const { archived } = zod_1.z.object({ archived: zod_1.z.boolean().default(true) }).parse(req.body ?? {});
    await (0, db_1.query)(`UPDATE channels SET is_archived = $2 WHERE id = $1`, [ch.id, archived]);
    (0, hub_1.emitToChannel)(ch.id, 'channel.updated', { id: ch.id, is_archived: archived });
    res.status(204).end();
}));
r.post('/channels/:id/join', (0, errors_1.ah)(async (req, res) => {
    const ch = await (0, access_1.requireChannelAccess)((0, auth_1.uid)(req), req.params.id);
    if (ch.type !== 'public')
        throw (0, errors_1.forbidden)('Private channel: ask a member to add you');
    await (0, db_1.query)(`INSERT INTO channel_members (channel_id, user_id) VALUES ($1,$2) ON CONFLICT DO NOTHING`, [
        ch.id,
        (0, auth_1.uid)(req),
    ]);
    (0, hub_1.joinUserToChannel)((0, auth_1.uid)(req), ch.id);
    (0, hub_1.emitToChannel)(ch.id, 'member.channel_joined', { channel_id: ch.id, user_id: (0, auth_1.uid)(req) });
    res.status(204).end();
}));
r.post('/channels/:id/leave', (0, errors_1.ah)(async (req, res) => {
    const ch = await (0, access_1.requireChannelAccess)((0, auth_1.uid)(req), req.params.id);
    if (ch.type === 'dm')
        throw (0, errors_1.badRequest)('Cannot leave a DM');
    await (0, db_1.query)(`DELETE FROM channel_members WHERE channel_id = $1 AND user_id = $2`, [ch.id, (0, auth_1.uid)(req)]);
    (0, hub_1.removeUserFromChannel)((0, auth_1.uid)(req), ch.id);
    (0, hub_1.emitToChannel)(ch.id, 'member.channel_left', { channel_id: ch.id, user_id: (0, auth_1.uid)(req) });
    res.status(204).end();
}));
r.get('/channels/:id/members', (0, errors_1.ah)(async (req, res) => {
    const ch = await (0, access_1.requireChannelAccess)((0, auth_1.uid)(req), req.params.id);
    res.json(await (0, db_1.query)(`SELECT u.id, u.full_name, u.display_name, u.avatar_url, u.title FROM channel_members cm
       JOIN users u ON u.id = cm.user_id WHERE cm.channel_id = $1 ORDER BY u.full_name`, [ch.id]));
}));
r.post('/channels/:id/members', (0, errors_1.ah)(async (req, res) => {
    const ch = await (0, access_1.requireChannelAccess)((0, auth_1.uid)(req), req.params.id, true);
    if (ch.type === 'dm')
        throw (0, errors_1.badRequest)('Open a group DM instead');
    const { user_ids } = zod_1.z.object({ user_ids: zod_1.z.array(zod_1.z.string().uuid()).min(1).max(500) }).parse(req.body);
    const added = await (0, db_1.query)(`INSERT INTO channel_members (channel_id, user_id)
     SELECT $1, wm.user_id FROM workspace_members wm
     WHERE wm.workspace_id = $2 AND wm.user_id = ANY($3) AND wm.deactivated_at IS NULL
     ON CONFLICT DO NOTHING RETURNING user_id`, [ch.id, ch.workspace_id, user_ids]);
    added.forEach(({ user_id }) => {
        (0, hub_1.joinUserToChannel)(user_id, ch.id);
        (0, hub_1.emitToUser)(user_id, 'channel.created', ch);
        (0, hub_1.emitToChannel)(ch.id, 'member.channel_joined', { channel_id: ch.id, user_id });
    });
    res.json({ added: added.map((a) => a.user_id) });
}));
/** Mark read up to a sequence number (drives unread badges on all devices). */
r.post('/channels/:id/read', (0, errors_1.ah)(async (req, res) => {
    const ch = await (0, access_1.requireChannelAccess)((0, auth_1.uid)(req), req.params.id);
    const { seq } = zod_1.z.object({ seq: zod_1.z.number().int().nonnegative() }).parse(req.body);
    await (0, db_1.query)(`UPDATE channel_members SET last_read_seq = GREATEST(last_read_seq, $3) WHERE channel_id = $1 AND user_id = $2`, [ch.id, (0, auth_1.uid)(req), seq]);
    await (0, db_1.query)(`UPDATE notifications n SET read_at = now() FROM messages m
     WHERE n.message_id = m.id AND m.channel_id = $1 AND n.user_id = $2 AND m.seq <= $3 AND n.read_at IS NULL`, [ch.id, (0, auth_1.uid)(req), seq]);
    (0, hub_1.emitToUser)((0, auth_1.uid)(req), 'channel.read', { channel_id: ch.id, seq });
    res.status(204).end();
}));
r.patch('/channels/:id/preferences', (0, errors_1.ah)(async (req, res) => {
    const ch = await (0, access_1.requireChannelAccess)((0, auth_1.uid)(req), req.params.id);
    const { notify } = zod_1.z.object({ notify: zod_1.z.enum(['all', 'mentions', 'none']) }).parse(req.body);
    await (0, db_1.query)(`UPDATE channel_members SET notify = $3 WHERE channel_id = $1 AND user_id = $2`, [
        ch.id,
        (0, auth_1.uid)(req),
        notify,
    ]);
    res.status(204).end();
}));
exports.default = r;
