import { Router } from 'express';
import { z } from 'zod';
import { one, query } from '../lib/db';
import { ah } from '../lib/errors';
import { requireWorkspaceRole } from '../lib/access';
import { requireAuth, uid } from '../middleware/auth';

const r = Router();
r.use(requireAuth);

// ---------- Workspace Analytics ----------
r.get('/workspaces/:wsId/analytics', ah(async (req, res) => {
  await requireWorkspaceRole(uid(req), req.params.wsId, 'admin');
  const [users, channels, messages, files] = await Promise.all([
    one<{ total: number; active: number }>(
      `SELECT count(*)::int AS total, count(*) FILTER (WHERE deactivated_at IS NULL)::int AS active
       FROM workspace_members WHERE workspace_id = $1`,
      [req.params.wsId],
    ),
    one<{ total: number }>(`SELECT count(*)::int AS total FROM channels WHERE workspace_id = $1`, [req.params.wsId]),
    one<{ total: number }>(
      `SELECT count(*)::int AS total FROM messages m JOIN channels c ON c.id = m.channel_id
       WHERE c.workspace_id = $1 AND m.deleted_at IS NULL`,
      [req.params.wsId],
    ),
    one<{ total_files: number; total_bytes: number }>(
      `SELECT count(*)::int AS total_files, COALESCE(sum(size_bytes), 0)::bigint AS total_bytes
       FROM files WHERE workspace_id = $1 AND status = 'ready'`,
      [req.params.wsId],
    ),
  ]);
  res.json({ users, channels, messages, files });
}));

// ---------- Audit Logs ----------
r.get('/workspaces/:wsId/audit-logs', ah(async (req, res) => {
  await requireWorkspaceRole(uid(req), req.params.wsId, 'admin');
  res.json(
    await query(
      `SELECT a.*, u.full_name AS actor_name FROM audit_log a
       LEFT JOIN users u ON u.id = a.actor_id
       WHERE a.workspace_id = $1 ORDER BY a.created_at DESC LIMIT 100`,
      [req.params.wsId],
    ),
  );
}));

// ---------- Workspace Files Directory ----------
r.get('/workspaces/:wsId/files', ah(async (req, res) => {
  await requireWorkspaceRole(uid(req), req.params.wsId);
  res.json(
    await query(
      `SELECT f.*, u.full_name AS uploader_name FROM files f
       LEFT JOIN users u ON u.id = f.uploader_id
       WHERE f.workspace_id = $1 ORDER BY f.created_at DESC LIMIT 100`,
      [req.params.wsId],
    ),
  );
}));

// ---------- AI Assistant (Requires GEMINI_API_KEY in .env) ----------
r.post('/workspaces/:wsId/ai/summarize', ah(async (req, res) => {
  await requireWorkspaceRole(uid(req), req.params.wsId);
  const { channel_id } = z.object({ channel_id: z.string().uuid() }).parse(req.body);
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return res.status(501).json({
      error: 'AI Assistant requires GEMINI_API_KEY in .env',
      configured: false,
    });
  }
  const msgs = await query<{ body: string; author_name: string }>(
    `SELECT m.body, COALESCE(u.full_name, m.bot_name, 'User') AS author_name
     FROM messages m LEFT JOIN users u ON u.id = m.user_id
     WHERE m.channel_id = $1 AND m.deleted_at IS NULL ORDER BY m.seq DESC LIMIT 30`,
    [channel_id],
  );
  const transcript = msgs.reverse().map((m) => `${m.author_name}: ${m.body}`).join('\n');
  const aiRes = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${apiKey}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ parts: [{ text: `Summarize this Slack channel conversation and list key action items:\n\n${transcript}` }] }],
      }),
    },
  );
  const data: any = await aiRes.json();
  const summary = data?.candidates?.[0]?.content?.parts?.[0]?.text || 'No summary generated.';
  res.json({ summary });
}));

export default r;
