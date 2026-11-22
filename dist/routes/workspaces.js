"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.inviteRouter = void 0;
const express_1 = require("express");
const zod_1 = require("zod");
const db_1 = require("../lib/db");
const errors_1 = require("../lib/errors");
const access_1 = require("../lib/access");
const tokens_1 = require("../lib/tokens");
const auth_1 = require("../middleware/auth");
const hub_1 = require("../realtime/hub");
const presence_1 = require("../realtime/presence");
const r = (0, express_1.Router)();
r.use(auth_1.requireAuth);
const slugify = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40);
/** Create workspace: creator becomes owner, #general and #random are created. */
r.post('/', (0, errors_1.ah)(async (req, res) => {
    const b = zod_1.z.object({ name: zod_1.z.string().min(2).max(60), slug: zod_1.z.string().max(40).optional() }).parse(req.body);
    const slug = slugify(b.slug || b.name);
    if (!slug)
        throw (0, errors_1.badRequest)('Invalid slug');
    const ws = await (0, db_1.tx)(async (c) => {
        const w = (await c.query(`INSERT INTO workspaces (name, slug, created_by) VALUES ($1,$2,$3) RETURNING *`, [
            b.name,
            slug,
            (0, auth_1.uid)(req),
        ])).rows[0];
        await c.query(`INSERT INTO workspace_members (workspace_id, user_id, role) VALUES ($1,$2,'owner')`, [
            w.id,
            (0, auth_1.uid)(req),
        ]);
        for (const [name, isDefault] of [['general', true], ['random', true]]) {
            const ch = (await c.query(`INSERT INTO channels (workspace_id, name, type, is_default, created_by) VALUES ($1,$2,'public',$3,$4)
           RETURNING id`, [w.id, name, isDefault, (0, auth_1.uid)(req)])).rows[0];
            await c.query(`INSERT INTO channel_members (channel_id, user_id) VALUES ($1,$2)`, [ch.id, (0, auth_1.uid)(req)]);
        }
        return w;
    });
    res.status(201).json(ws);
}));
r.get('/:wsId', (0, errors_1.ah)(async (req, res) => {
    const role = await (0, access_1.requireWorkspaceRole)((0, auth_1.uid)(req), req.params.wsId);
    const ws = await (0, db_1.one)(`SELECT * FROM workspaces WHERE id = $1`, [req.params.wsId]);
    res.json({ ...ws, my_role: role });
}));
r.patch('/:wsId', (0, errors_1.ah)(async (req, res) => {
    await (0, access_1.requireWorkspaceRole)((0, auth_1.uid)(req), req.params.wsId, 'admin');
    const b = zod_1.z.object({
        name: zod_1.z.string().min(2).max(60).optional(),
        icon_url: zod_1.z.string().url().nullable().optional(),
    }).parse(req.body);
    const ws = await (0, db_1.one)(`UPDATE workspaces SET name = COALESCE($2, name), icon_url = COALESCE($3, icon_url) WHERE id = $1 RETURNING *`, [req.params.wsId, b.name ?? null, b.icon_url ?? null]);
    (0, hub_1.emitToWorkspace)(ws.id, 'workspace.updated', ws);
    res.json(ws);
}));
/** Member directory with live presence. */
r.get('/:wsId/members', (0, errors_1.ah)(async (req, res) => {
    await (0, access_1.requireWorkspaceRole)((0, auth_1.uid)(req), req.params.wsId);
    const members = await (0, db_1.query)(`SELECT u.id, u.email, u.full_name, u.display_name, u.avatar_url, u.title, u.status_text, u.status_emoji, wm.role
     FROM workspace_members wm JOIN users u ON u.id = wm.user_id
     WHERE wm.workspace_id = $1 AND wm.deactivated_at IS NULL ORDER BY u.full_name`, [req.params.wsId]);
    const presence = await (0, presence_1.getPresence)(members.map((m) => m.id));
    res.json(members.map((m) => ({ ...m, presence: presence[m.id] ?? 'offline' })));
}));
r.patch('/:wsId/members/:userId', (0, errors_1.ah)(async (req, res) => {
    await (0, access_1.requireWorkspaceRole)((0, auth_1.uid)(req), req.params.wsId, 'admin');
    const b = zod_1.z.object({
        role: zod_1.z.enum(['admin', 'member', 'guest']).optional(),
        deactivated: zod_1.z.boolean().optional(),
    }).parse(req.body);
    const target = await (0, db_1.one)(`SELECT role FROM workspace_members WHERE workspace_id = $1 AND user_id = $2`, [req.params.wsId, req.params.userId]);
    if (!target)
        throw (0, errors_1.notFound)('Member not found');
    if (target.role === 'owner')
        throw (0, errors_1.badRequest)('Owner cannot be changed');
    await (0, db_1.query)(`UPDATE workspace_members SET role = COALESCE($3::workspace_role, role),
     deactivated_at = CASE WHEN $4::boolean IS NULL THEN deactivated_at WHEN $4 THEN now() ELSE NULL END
     WHERE workspace_id = $1 AND user_id = $2`, [req.params.wsId, req.params.userId, b.role ?? null, b.deactivated ?? null]);
    await (0, db_1.query)(`INSERT INTO audit_log (workspace_id, actor_id, action, target, meta) VALUES ($1,$2,'member.update',$3,$4)`, [req.params.wsId, (0, auth_1.uid)(req), req.params.userId, b]);
    res.status(204).end();
}));
/** Invite links: share the token by email/WhatsApp; accepting adds the user to the workspace. */
r.post('/:wsId/invites', (0, errors_1.ah)(async (req, res) => {
    await (0, access_1.requireWorkspaceRole)((0, auth_1.uid)(req), req.params.wsId, 'admin');
    const b = zod_1.z.object({
        email: zod_1.z.string().email().optional(),
        role: zod_1.z.enum(['admin', 'member', 'guest']).default('member'),
    }).parse(req.body);
    const token = (0, tokens_1.randomToken)();
    await (0, db_1.query)(`INSERT INTO invites (workspace_id, email, role, token_hash, invited_by, expires_at)
     VALUES ($1,$2,$3,$4,$5, now() + interval '7 days')`, [req.params.wsId, b.email ?? null, b.role, (0, tokens_1.hashToken)(token), (0, auth_1.uid)(req)]);
    res.status(201).json({ token, expires_in_days: 7 });
}));
exports.inviteRouter = (0, express_1.Router)();
exports.inviteRouter.post('/:token/accept', auth_1.requireAuth, (0, errors_1.ah)(async (req, res) => {
    const inv = await (0, db_1.one)(`SELECT * FROM invites WHERE token_hash = $1 AND accepted_at IS NULL AND expires_at > now()`, [(0, tokens_1.hashToken)(req.params.token)]);
    if (!inv)
        throw (0, errors_1.notFound)('Invite invalid or expired');
    if (inv.email && inv.email.toLowerCase() !== req.user.email.toLowerCase()) {
        throw (0, errors_1.badRequest)('Invite is for another email');
    }
    const defaults = await (0, db_1.tx)(async (c) => {
        await c.query(`INSERT INTO workspace_members (workspace_id, user_id, role) VALUES ($1,$2,$3)
       ON CONFLICT (workspace_id, user_id) DO UPDATE SET deactivated_at = NULL`, [inv.workspace_id, (0, auth_1.uid)(req), inv.role]);
        if (inv.email)
            await c.query(`UPDATE invites SET accepted_at = now() WHERE id = $1`, [inv.id]);
        const chs = await c.query(`SELECT id FROM channels WHERE workspace_id = $1 AND is_default`, [inv.workspace_id]);
        for (const ch of chs.rows) {
            await c.query(`INSERT INTO channel_members (channel_id, user_id) VALUES ($1,$2) ON CONFLICT DO NOTHING`, [
                ch.id,
                (0, auth_1.uid)(req),
            ]);
        }
        return chs.rows.map((x) => x.id);
    });
    defaults.forEach((id) => (0, hub_1.joinUserToChannel)((0, auth_1.uid)(req), id));
    (0, hub_1.emitToWorkspace)(inv.workspace_id, 'member.joined', { user_id: (0, auth_1.uid)(req) });
    res.json({ workspace_id: inv.workspace_id });
}));
exports.default = r;
