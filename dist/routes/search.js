"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = require("express");
const zod_1 = require("zod");
const db_1 = require("../lib/db");
const errors_1 = require("../lib/errors");
const access_1 = require("../lib/access");
const auth_1 = require("../middleware/auth");
const r = (0, express_1.Router)();
r.use(auth_1.requireAuth);
/**
 * Full-text search using PostgreSQL tsvector (GIN index).
 * Only searches channels the caller can read: public channels + channels they belong to.
 * Filters: in:<channel-id>, from:<user-id> via query params.
 */
r.get('/workspaces/:wsId/search', (0, errors_1.ah)(async (req, res) => {
    await (0, access_1.requireWorkspaceRole)((0, auth_1.uid)(req), req.params.wsId);
    const q = zod_1.z.object({
        q: zod_1.z.string().min(1).max(200),
        channel_id: zod_1.z.string().uuid().optional(),
        from: zod_1.z.string().uuid().optional(),
        limit: zod_1.z.coerce.number().min(1).max(50).default(20),
        offset: zod_1.z.coerce.number().min(0).default(0),
    }).parse(req.query);
    const rows = await (0, db_1.query)(`SELECT m.id, m.channel_id, c.name AS channel_name, c.type AS channel_type, m.parent_id, m.seq,
            m.user_id, u.full_name AS author_name, m.created_at,
            ts_headline('simple', m.body, plainto_tsquery('simple', $3), 'StartSel=<mark>,StopSel=</mark>,MaxWords=30') AS snippet,
            ts_rank(m.search_tsv, plainto_tsquery('simple', $3)) AS rank
     FROM messages m
     JOIN channels c ON c.id = m.channel_id
     LEFT JOIN users u ON u.id = m.user_id
     WHERE c.workspace_id = $1
       AND m.deleted_at IS NULL
       AND m.search_tsv @@ plainto_tsquery('simple', $3)
       AND (c.type = 'public' OR EXISTS (SELECT 1 FROM channel_members cm WHERE cm.channel_id = c.id AND cm.user_id = $2))
       AND ($4::uuid IS NULL OR m.channel_id = $4)
       AND ($5::uuid IS NULL OR m.user_id = $5)
     ORDER BY rank DESC, m.created_at DESC
     LIMIT $6 OFFSET $7`, [req.params.wsId, (0, auth_1.uid)(req), q.q, q.channel_id ?? null, q.from ?? null, q.limit, q.offset]);
    res.json({ results: rows });
}));
/** Notification inbox ("Activity" tab). */
r.get('/workspaces/:wsId/notifications', (0, errors_1.ah)(async (req, res) => {
    await (0, access_1.requireWorkspaceRole)((0, auth_1.uid)(req), req.params.wsId);
    res.json(await (0, db_1.query)(`SELECT n.id, n.kind, n.read_at, n.created_at, m.id AS message_id, m.channel_id, m.body, u.full_name AS author_name
       FROM notifications n JOIN messages m ON m.id = n.message_id LEFT JOIN users u ON u.id = m.user_id
       WHERE n.user_id = $1 AND n.workspace_id = $2 AND m.deleted_at IS NULL
       ORDER BY n.created_at DESC LIMIT 100`, [(0, auth_1.uid)(req), req.params.wsId]));
}));
exports.default = r;
