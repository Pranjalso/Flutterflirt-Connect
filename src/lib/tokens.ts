import crypto from 'crypto';
import jwt from 'jsonwebtoken';
import { config } from '../config';
import { one, query } from './db';

export interface AccessClaims {
  sub: string; // user id
  email: string;
}

export function signAccessToken(claims: AccessClaims) {
  return jwt.sign(claims, config.JWT_ACCESS_SECRET, {
    expiresIn: config.ACCESS_TOKEN_TTL as jwt.SignOptions['expiresIn'],
  });
}

export function verifyAccessToken(token: string): AccessClaims {
  return jwt.verify(token, config.JWT_ACCESS_SECRET) as AccessClaims;
}

const sha256 = (s: string) => crypto.createHash('sha256').update(s).digest('hex');

/** Refresh tokens are random strings; only their hash is stored, so a DB leak can't be replayed. */
export async function issueRefreshToken(userId: string, userAgent?: string) {
  const raw = crypto.randomBytes(48).toString('base64url');
  await query(
    `INSERT INTO refresh_tokens (user_id, token_hash, user_agent, expires_at)
     VALUES ($1, $2, $3, now() + ($4 || ' days')::interval)`,
    [userId, sha256(raw), userAgent ?? null, String(config.REFRESH_TOKEN_TTL_DAYS)],
  );
  return raw;
}

/** Rotate: the old token is revoked and a new one issued. Reuse of a revoked token kills all sessions. */
export async function rotateRefreshToken(raw: string, userAgent?: string) {
  const row = await one<{ id: string; user_id: string; revoked_at: Date | null; expires_at: Date }>(
    `SELECT id, user_id, revoked_at, expires_at FROM refresh_tokens WHERE token_hash = $1`,
    [sha256(raw)],
  );
  if (!row) return null;
  if (row.revoked_at) {
    await query(
      `UPDATE refresh_tokens SET revoked_at = now() WHERE user_id = $1 AND revoked_at IS NULL`,
      [row.user_id],
    );
    return null;
  }
  if (row.expires_at < new Date()) return null;
  await query(`UPDATE refresh_tokens SET revoked_at = now() WHERE id = $1`, [row.id]);
  const next = await issueRefreshToken(row.user_id, userAgent);
  return { userId: row.user_id, refreshToken: next };
}

export async function revokeRefreshToken(raw: string) {
  await query(`UPDATE refresh_tokens SET revoked_at = now() WHERE token_hash = $1`, [sha256(raw)]);
}

export const hashToken = sha256;
export const randomToken = (bytes = 24) => crypto.randomBytes(bytes).toString('base64url');
