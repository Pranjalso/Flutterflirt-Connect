import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { one, query } from '../lib/db';
import { ah, conflict, unauthorized } from '../lib/errors';
import { issueRefreshToken, revokeRefreshToken, rotateRefreshToken, signAccessToken } from '../lib/tokens';
import { requireAuth, uid } from '../middleware/auth';
import { rateLimit } from '../middleware/rateLimit';
import { redis } from '../lib/redis';
import { sendOtpEmail } from '../lib/mailer';

const r = Router();
const authLimiter = rateLimit({ prefix: 'auth', windowSec: 60, max: 10 });

const PUBLIC_USER = `id, email, full_name, display_name, avatar_url, title, timezone, status_text, status_emoji, created_at`;

async function session(user: { id: string; email: string }, ua?: string) {
  return {
    accessToken: signAccessToken({ sub: user.id, email: user.email }),
    refreshToken: await issueRefreshToken(user.id, ua),
  };
}

r.post('/register', authLimiter, ah(async (req, res) => {
  const body = z.object({
    email: z.string().email(),
    password: z.string().min(8).max(128),
    full_name: z.string().min(1).max(80),
  }).parse(req.body);

  const exists = await one(`SELECT 1 FROM users WHERE email = $1`, [body.email]);
  if (exists) throw conflict('Email already registered');

  const hash = await bcrypt.hash(body.password, 12);
  const user = await one(
    `INSERT INTO users (email, password_hash, full_name) VALUES ($1,$2,$3) RETURNING ${PUBLIC_USER}`,
    [body.email, hash, body.full_name],
  );
  res.status(201).json({ user, ...(await session(user, req.headers['user-agent'])) });
}));

r.post('/login', authLimiter, ah(async (req, res) => {
  const body = z.object({ email: z.string().email(), password: z.string() }).parse(req.body);
  const row = await one(`SELECT ${PUBLIC_USER}, password_hash FROM users WHERE email = $1`, [body.email]);
  if (!row || !(await bcrypt.compare(body.password, row.password_hash))) throw unauthorized('Invalid email or password');
  delete row.password_hash;
  res.json({ user: row, ...(await session(row, req.headers['user-agent'])) });
}));

r.post('/refresh', ah(async (req, res) => {
  const { refreshToken } = z.object({ refreshToken: z.string() }).parse(req.body);
  const rotated = await rotateRefreshToken(refreshToken, req.headers['user-agent']);
  if (!rotated) throw unauthorized('Invalid refresh token');
  const user = await one(`SELECT id, email FROM users WHERE id = $1`, [rotated.userId]);
  res.json({
    accessToken: signAccessToken({ sub: user.id, email: user.email }),
    refreshToken: rotated.refreshToken,
  });
}));

r.post('/logout', ah(async (req, res) => {
  const { refreshToken } = z.object({ refreshToken: z.string() }).parse(req.body);
  await revokeRefreshToken(refreshToken);
  res.status(204).end();
}));

r.get('/me', requireAuth, ah(async (req, res) => {
  const user = await one(`SELECT ${PUBLIC_USER} FROM users WHERE id = $1`, [uid(req)]);
  const workspaces = await query(
    `SELECT w.id, w.name, w.slug, w.icon_url, wm.role FROM workspaces w
     JOIN workspace_members wm ON wm.workspace_id = w.id
     WHERE wm.user_id = $1 AND wm.deactivated_at IS NULL ORDER BY w.name`,
    [uid(req)],
  );
  res.json({ user, workspaces });
}));

r.patch('/me', requireAuth, ah(async (req, res) => {
  const b = z.object({
    full_name: z.string().min(1).max(80).optional(),
    display_name: z.string().max(80).nullable().optional(),
    avatar_url: z.string().url().nullable().optional(),
    title: z.string().max(120).nullable().optional(),
    timezone: z.string().max(64).optional(),
    status_text: z.string().max(100).nullable().optional(),
    status_emoji: z.string().max(32).nullable().optional(),
  }).parse(req.body);

  const keys = Object.keys(b);
  if (!keys.length) return res.json(await one(`SELECT ${PUBLIC_USER} FROM users WHERE id = $1`, [uid(req)]));
  const sets = keys.map((k, i) => `${k} = $${i + 2}`).join(', ');
  const user = await one(`UPDATE users SET ${sets} WHERE id = $1 RETURNING ${PUBLIC_USER}`, [
    uid(req),
    ...Object.values(b),
  ]);
  res.json(user);
}));

r.post('/send-otp', authLimiter, ah(async (req, res) => {
  const { email } = z.object({ email: z.string().email() }).parse(req.body);
  const norm = email.toLowerCase().trim();
  const code = String(Math.floor(100000 + Math.random() * 900000));
  await redis.set(`otp:${norm}`, code, 'EX', 600);
  const sent = await sendOtpEmail({ to: norm, code });
  res.json({ ok: true, email_sent: sent });
}));

r.post('/verify-otp', authLimiter, ah(async (req, res) => {
  const { email, code } = z.object({
    email: z.string().email(),
    code: z.string().length(6),
  }).parse(req.body);
  const norm = email.toLowerCase().trim();
  const saved = await redis.get(`otp:${norm}`);
  if (!saved || saved !== code.trim()) {
    throw unauthorized('Invalid or expired verification code');
  }
  await redis.del(`otp:${norm}`);
  res.json({ verified: true });
}));

r.get('/google', (_req, res) => {
  const clientId = process.env.GOOGLE_CLIENT_ID;
  const publicUrl = (process.env.PUBLIC_URL || 'http://localhost:4100').replace(/\/$/, '');
  if (!clientId) {
    res.status(501).json({ error: 'GOOGLE_CLIENT_ID is not configured' });
    return;
  }
  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: `${publicUrl}/api/v1/auth/google/callback`,
    response_type: 'code',
    scope: 'openid email profile',
    prompt: 'select_account',
  });
  res.redirect(`https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`);
});

r.get('/google/callback', ah(async (req, res) => {
  const code = String(req.query.code || '');
  const clientId = process.env.GOOGLE_CLIENT_ID;
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET;
  const publicUrl = (process.env.PUBLIC_URL || 'http://localhost:4100').replace(/\/$/, '');
  const frontendOrigin =
    (process.env.CORS_ORIGINS || '').split(',').map((s) => s.trim()).find((s) => s && s !== '*') ||
    'http://localhost:3000';

  if (!code || !clientId || !clientSecret) {
    res.redirect(`${frontendOrigin}/?auth_error=google_oauth_failed`);
    return;
  }

  const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      code,
      client_id: clientId,
      client_secret: clientSecret,
      redirect_uri: `${publicUrl}/api/v1/auth/google/callback`,
      grant_type: 'authorization_code',
    }),
  });
  const tokenData = (await tokenRes.json()) as { access_token?: string };
  if (!tokenData.access_token) {
    res.redirect(`${frontendOrigin}/?auth_error=google_token_failed`);
    return;
  }

  const profileRes = await fetch('https://www.googleapis.com/oauth2/v2/userinfo', {
    headers: { Authorization: `Bearer ${tokenData.access_token}` },
  });
  const profile = (await profileRes.json()) as { email?: string; name?: string; picture?: string };
  if (!profile.email) {
    res.redirect(`${frontendOrigin}/?auth_error=google_email_missing`);
    return;
  }

  const normEmail = profile.email.toLowerCase().trim();
  let user = await one<{ id: string; email: string }>(
    `SELECT id, email FROM users WHERE lower(email) = $1`,
    [normEmail],
  );
  if (!user) {
    const randomPass = await bcrypt.hash(Math.random().toString(36) + Date.now(), 10);
    user = await one<{ id: string; email: string }>(
      `INSERT INTO users (email, password_hash, full_name, display_name, avatar_url)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING id, email`,
      [normEmail, randomPass, profile.name || normEmail.split('@')[0], profile.name || normEmail.split('@')[0], profile.picture || null],
    );
  }

  const tokens = await session(user!, req.headers['user-agent']);
  const redirectParams = new URLSearchParams({
    access_token: tokens.accessToken,
    refresh_token: tokens.refreshToken,
  });
  res.redirect(`${frontendOrigin}/?${redirectParams.toString()}`);
}));

export default r;
