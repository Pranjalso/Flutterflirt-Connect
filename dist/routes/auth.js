"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = require("express");
const bcryptjs_1 = __importDefault(require("bcryptjs"));
const zod_1 = require("zod");
const db_1 = require("../lib/db");
const errors_1 = require("../lib/errors");
const tokens_1 = require("../lib/tokens");
const auth_1 = require("../middleware/auth");
const rateLimit_1 = require("../middleware/rateLimit");
const r = (0, express_1.Router)();
const authLimiter = (0, rateLimit_1.rateLimit)({ prefix: 'auth', windowSec: 60, max: 10 });
const PUBLIC_USER = `id, email, full_name, display_name, avatar_url, title, timezone, status_text, status_emoji, created_at`;
async function session(user, ua) {
    return {
        accessToken: (0, tokens_1.signAccessToken)({ sub: user.id, email: user.email }),
        refreshToken: await (0, tokens_1.issueRefreshToken)(user.id, ua),
    };
}
r.post('/register', authLimiter, (0, errors_1.ah)(async (req, res) => {
    const body = zod_1.z.object({
        email: zod_1.z.string().email(),
        password: zod_1.z.string().min(8).max(128),
        full_name: zod_1.z.string().min(1).max(80),
    }).parse(req.body);
    const exists = await (0, db_1.one)(`SELECT 1 FROM users WHERE email = $1`, [body.email]);
    if (exists)
        throw (0, errors_1.conflict)('Email already registered');
    const hash = await bcryptjs_1.default.hash(body.password, 12);
    const user = await (0, db_1.one)(`INSERT INTO users (email, password_hash, full_name) VALUES ($1,$2,$3) RETURNING ${PUBLIC_USER}`, [body.email, hash, body.full_name]);
    res.status(201).json({ user, ...(await session(user, req.headers['user-agent'])) });
}));
r.post('/login', authLimiter, (0, errors_1.ah)(async (req, res) => {
    const body = zod_1.z.object({ email: zod_1.z.string().email(), password: zod_1.z.string() }).parse(req.body);
    const row = await (0, db_1.one)(`SELECT ${PUBLIC_USER}, password_hash FROM users WHERE email = $1`, [body.email]);
    if (!row || !(await bcryptjs_1.default.compare(body.password, row.password_hash)))
        throw (0, errors_1.unauthorized)('Invalid email or password');
    delete row.password_hash;
    res.json({ user: row, ...(await session(row, req.headers['user-agent'])) });
}));
r.post('/refresh', (0, errors_1.ah)(async (req, res) => {
    const { refreshToken } = zod_1.z.object({ refreshToken: zod_1.z.string() }).parse(req.body);
    const rotated = await (0, tokens_1.rotateRefreshToken)(refreshToken, req.headers['user-agent']);
    if (!rotated)
        throw (0, errors_1.unauthorized)('Invalid refresh token');
    const user = await (0, db_1.one)(`SELECT id, email FROM users WHERE id = $1`, [rotated.userId]);
    res.json({
        accessToken: (0, tokens_1.signAccessToken)({ sub: user.id, email: user.email }),
        refreshToken: rotated.refreshToken,
    });
}));
r.post('/logout', (0, errors_1.ah)(async (req, res) => {
    const { refreshToken } = zod_1.z.object({ refreshToken: zod_1.z.string() }).parse(req.body);
    await (0, tokens_1.revokeRefreshToken)(refreshToken);
    res.status(204).end();
}));
r.get('/me', auth_1.requireAuth, (0, errors_1.ah)(async (req, res) => {
    const user = await (0, db_1.one)(`SELECT ${PUBLIC_USER} FROM users WHERE id = $1`, [(0, auth_1.uid)(req)]);
    const workspaces = await (0, db_1.query)(`SELECT w.id, w.name, w.slug, w.icon_url, wm.role FROM workspaces w
     JOIN workspace_members wm ON wm.workspace_id = w.id
     WHERE wm.user_id = $1 AND wm.deactivated_at IS NULL ORDER BY w.name`, [(0, auth_1.uid)(req)]);
    res.json({ user, workspaces });
}));
r.patch('/me', auth_1.requireAuth, (0, errors_1.ah)(async (req, res) => {
    const b = zod_1.z.object({
        full_name: zod_1.z.string().min(1).max(80).optional(),
        display_name: zod_1.z.string().max(80).nullable().optional(),
        avatar_url: zod_1.z.string().url().nullable().optional(),
        title: zod_1.z.string().max(120).nullable().optional(),
        timezone: zod_1.z.string().max(64).optional(),
        status_text: zod_1.z.string().max(100).nullable().optional(),
        status_emoji: zod_1.z.string().max(32).nullable().optional(),
    }).parse(req.body);
    const keys = Object.keys(b);
    if (!keys.length)
        return res.json(await (0, db_1.one)(`SELECT ${PUBLIC_USER} FROM users WHERE id = $1`, [(0, auth_1.uid)(req)]));
    const sets = keys.map((k, i) => `${k} = $${i + 2}`).join(', ');
    const user = await (0, db_1.one)(`UPDATE users SET ${sets} WHERE id = $1 RETURNING ${PUBLIC_USER}`, [
        (0, auth_1.uid)(req),
        ...Object.values(b),
    ]);
    res.json(user);
}));
exports.default = r;
