"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.webhookPublic = exports.webhookAdmin = void 0;
const express_1 = require("express");
const zod_1 = require("zod");
const db_1 = require("../lib/db");
const errors_1 = require("../lib/errors");
const access_1 = require("../lib/access");
const messageService_1 = require("../lib/messageService");
const tokens_1 = require("../lib/tokens");
const auth_1 = require("../middleware/auth");
const rateLimit_1 = require("../middleware/rateLimit");
/**
 * Incoming webhooks let other systems (EVServe, BizBox, CI, monitoring) post into a channel:
 * curl -X POST https://connect.flutterflirt.com/hooks/<token> -H 'Content-Type: application/json' \
 * -d '{"text":"Deployment finished", "username":"CI Bot"}'
 */
exports.webhookAdmin = (0, express_1.Router)();
exports.webhookAdmin.use(auth_1.requireAuth);
exports.webhookAdmin.post('/channels/:id/webhooks', (0, errors_1.ah)(async (req, res) => {
    const ch = await (0, access_1.requireChannelAccess)((0, auth_1.uid)(req), req.params.id, true);
    await (0, access_1.requireWorkspaceRole)((0, auth_1.uid)(req), ch.workspace_id, 'admin');
    const { name } = zod_1.z.object({ name: zod_1.z.string().min(1).max(60) }).parse(req.body);
    const token = (0, tokens_1.randomToken)(32);
    const hook = await (0, db_1.one)(`INSERT INTO incoming_webhooks (workspace_id, channel_id, name, token_hash, created_by)
     VALUES ($1,$2,$3,$4,$5) RETURNING id, name, created_at`, [ch.workspace_id, ch.id, name, (0, tokens_1.hashToken)(token), (0, auth_1.uid)(req)]);
    res.status(201).json({ ...hook, url: `/hooks/${token}` }); // token is shown only once
}));
exports.webhookAdmin.get('/workspaces/:wsId/webhooks', (0, errors_1.ah)(async (req, res) => {
    await (0, access_1.requireWorkspaceRole)((0, auth_1.uid)(req), req.params.wsId, 'admin');
    res.json(await (0, db_1.query)(`SELECT h.id, h.name, h.channel_id, c.name AS channel_name, h.created_at FROM incoming_webhooks h
       JOIN channels c ON c.id = h.channel_id WHERE h.workspace_id = $1 ORDER BY h.created_at DESC`, [req.params.wsId]));
}));
exports.webhookAdmin.delete('/webhooks/:id', (0, errors_1.ah)(async (req, res) => {
    const h = await (0, db_1.one)(`SELECT workspace_id FROM incoming_webhooks WHERE id = $1`, [req.params.id]);
    if (!h)
        throw (0, errors_1.notFound)();
    await (0, access_1.requireWorkspaceRole)((0, auth_1.uid)(req), h.workspace_id, 'admin');
    await (0, db_1.query)(`DELETE FROM incoming_webhooks WHERE id = $1`, [req.params.id]);
    res.status(204).end();
}));
exports.webhookPublic = (0, express_1.Router)();
exports.webhookPublic.post('/:token', (0, rateLimit_1.rateLimit)({ prefix: 'hook', windowSec: 60, max: 60 }), (0, errors_1.ah)(async (req, res) => {
    const hook = await (0, db_1.one)(`SELECT * FROM incoming_webhooks WHERE token_hash = $1`, [(0, tokens_1.hashToken)(req.params.token)]);
    if (!hook)
        throw (0, errors_1.notFound)('Unknown webhook');
    const b = zod_1.z.object({ text: zod_1.z.string().min(1).max(40000), username: zod_1.z.string().max(60).optional() }).parse(req.body);
    const channel = await (0, db_1.one)(`SELECT id, workspace_id, name, type, is_archived FROM channels WHERE id = $1`, [hook.channel_id]);
    if (!channel || channel.is_archived)
        throw (0, errors_1.notFound)('Channel unavailable');
    await (0, messageService_1.postMessage)({ channel, userId: null, botName: b.username ?? hook.name, body: b.text });
    res.json({ ok: true });
}));
