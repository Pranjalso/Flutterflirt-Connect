"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.randomToken = exports.hashToken = void 0;
exports.signAccessToken = signAccessToken;
exports.verifyAccessToken = verifyAccessToken;
exports.issueRefreshToken = issueRefreshToken;
exports.rotateRefreshToken = rotateRefreshToken;
exports.revokeRefreshToken = revokeRefreshToken;
const crypto_1 = __importDefault(require("crypto"));
const jsonwebtoken_1 = __importDefault(require("jsonwebtoken"));
const config_1 = require("../config");
const db_1 = require("./db");
function signAccessToken(claims) {
    return jsonwebtoken_1.default.sign(claims, config_1.config.JWT_ACCESS_SECRET, {
        expiresIn: config_1.config.ACCESS_TOKEN_TTL,
    });
}
function verifyAccessToken(token) {
    return jsonwebtoken_1.default.verify(token, config_1.config.JWT_ACCESS_SECRET);
}
const sha256 = (s) => crypto_1.default.createHash('sha256').update(s).digest('hex');
/** Refresh tokens are random strings; only their hash is stored, so a DB leak can't be replayed. */
async function issueRefreshToken(userId, userAgent) {
    const raw = crypto_1.default.randomBytes(48).toString('base64url');
    await (0, db_1.query)(`INSERT INTO refresh_tokens (user_id, token_hash, user_agent, expires_at)
     VALUES ($1, $2, $3, now() + ($4 || ' days')::interval)`, [userId, sha256(raw), userAgent ?? null, String(config_1.config.REFRESH_TOKEN_TTL_DAYS)]);
    return raw;
}
/** Rotate: the old token is revoked and a new one issued. Reuse of a revoked token kills all sessions. */
async function rotateRefreshToken(raw, userAgent) {
    const row = await (0, db_1.one)(`SELECT id, user_id, revoked_at, expires_at FROM refresh_tokens WHERE token_hash = $1`, [sha256(raw)]);
    if (!row)
        return null;
    if (row.revoked_at) {
        await (0, db_1.query)(`UPDATE refresh_tokens SET revoked_at = now() WHERE user_id = $1 AND revoked_at IS NULL`, [row.user_id]);
        return null;
    }
    if (row.expires_at < new Date())
        return null;
    await (0, db_1.query)(`UPDATE refresh_tokens SET revoked_at = now() WHERE id = $1`, [row.id]);
    const next = await issueRefreshToken(row.user_id, userAgent);
    return { userId: row.user_id, refreshToken: next };
}
async function revokeRefreshToken(raw) {
    await (0, db_1.query)(`UPDATE refresh_tokens SET revoked_at = now() WHERE token_hash = $1`, [sha256(raw)]);
}
exports.hashToken = sha256;
const randomToken = (bytes = 24) => crypto_1.default.randomBytes(bytes).toString('base64url');
exports.randomToken = randomToken;
