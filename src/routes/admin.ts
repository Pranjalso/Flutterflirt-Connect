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

r.patch('/workspaces/:wsId/settings', ah(async (req, res) => {
  await requireWorkspaceRole(uid(req), req.params.wsId, 'admin');
  const { name } = z.object({ name: z.string().min(2).max(80) }).parse(req.body);
  const ws = await one(`UPDATE workspaces SET name = $1 WHERE id = $2 RETURNING *`, [name.trim(), req.params.wsId]);
  try {
    await query(
      `INSERT INTO audit_logs (workspace_id, actor_id, action, target_type, target_id, metadata)
       VALUES ($1,$2,'workspace.updated','workspace',$2,$3)`,
      [req.params.wsId, uid(req), JSON.stringify({ name: name.trim() })],
    );
  } catch { /* ignore audit log schema mismatch */ }
  res.json(ws);
}));

r.get('/workspaces/:wsId/invites', ah(async (req, res) => {
  await requireWorkspaceRole(uid(req), req.params.wsId, 'admin');
  const rows = await query(
    `SELECT i.id, i.email, i.role, i.expires_at, i.created_at, u.full_name AS invited_by_name
     FROM invites i
     LEFT JOIN users u ON u.id = i.invited_by
     WHERE i.workspace_id = $1 AND i.accepted_at IS NULL
     ORDER BY i.created_at DESC LIMIT 50`,
    [req.params.wsId],
  );
  res.json(rows);
}));

r.delete('/workspaces/:wsId/invites/:inviteId', ah(async (req, res) => {
  await requireWorkspaceRole(uid(req), req.params.wsId, 'admin');
  await query(`DELETE FROM invites WHERE id = $1 AND workspace_id = $2`, [req.params.inviteId, req.params.wsId]);
  res.status(204).end();
}));

r.patch('/workspaces/:wsId/members/:userId/role', ah(async (req, res) => {
  await requireWorkspaceRole(uid(req), req.params.wsId, 'owner');
  const { role } = z.object({ role: z.enum(['admin', 'member', 'guest']) }).parse(req.body);
  await query(
    `UPDATE workspace_members SET role = $1 WHERE workspace_id = $2 AND user_id = $3 AND role <> 'owner'`,
    [role, req.params.wsId, req.params.userId],
  );
  await query(
    `INSERT INTO audit_logs (workspace_id, actor_id, action, target_type, target_id, meta)
     VALUES ($1,$2,'member.role_updated','user',$3,$4)`,
    [req.params.wsId, uid(req), req.params.userId, JSON.stringify({ role })],
  );
  res.json({ ok: true, role });
}));

r.get('/workspaces/:wsId/admin/channels', ah(async (req, res) => {
  await requireWorkspaceRole(uid(req), req.params.wsId, 'admin');
  const rows = await query(
    `SELECT c.id, c.name, c.type, c.is_archived, c.created_at,
            (SELECT count(*)::int FROM channel_members cm WHERE cm.channel_id = c.id) AS member_count
     FROM channels c
     WHERE c.workspace_id = $1 AND c.type IN ('public','private')
     ORDER BY c.created_at ASC`,
    [req.params.wsId],
  );
  res.json(rows.map((r: any) => ({ ...r, archived_at: r.is_archived ? r.created_at : null })));
}));

r.post('/workspaces/:wsId/admin/channels/:channelId/archive', ah(async (req, res) => {
  await requireWorkspaceRole(uid(req), req.params.wsId, 'admin');
  const { archived } = z.object({ archived: z.boolean() }).parse(req.body);
  const ch = await one(
    `UPDATE channels SET is_archived = $1
     WHERE id = $2 AND workspace_id = $3 RETURNING id, name, is_archived`,
    [archived, req.params.channelId, req.params.wsId],
  );
  res.json({ ...ch, archived_at: ch?.is_archived ? new Date().toISOString() : null });
}));

export default r;
