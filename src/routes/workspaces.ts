import { Router } from 'express';
import { z } from 'zod';
import { one, query, tx } from '../lib/db';
import { ah, badRequest, notFound } from '../lib/errors';
import { requireWorkspaceRole } from '../lib/access';
import { hashToken, randomToken } from '../lib/tokens';
import { sendInviteEmail } from '../lib/mailer';
import { requireAuth, uid } from '../middleware/auth';
import { emitToWorkspace, joinUserToChannel } from '../realtime/hub';
import { getPresence } from '../realtime/presence';

const r = Router();
r.use(requireAuth);

const slugify = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40);

/** Create workspace: creator becomes owner, #general and #random are created. */
r.post('/', ah(async (req, res) => {
  const b = z.object({ name: z.string().min(2).max(60), slug: z.string().max(40).optional() }).parse(req.body);
  const slug = slugify(b.slug || b.name);
  if (!slug) throw badRequest('Invalid slug');

  const ws = await tx(async (c) => {
    const w = (
      await c.query(`INSERT INTO workspaces (name, slug, created_by) VALUES ($1,$2,$3) RETURNING *`, [
        b.name,
        slug,
        uid(req),
      ])
    ).rows[0];

    await c.query(`INSERT INTO workspace_members (workspace_id, user_id, role) VALUES ($1,$2,'owner')`, [
      w.id,
      uid(req),
    ]);

    for (const [name, isDefault] of [['general', true], ['random', true]] as const) {
      const ch = (
        await c.query(
          `INSERT INTO channels (workspace_id, name, type, is_default, created_by) VALUES ($1,$2,'public',$3,$4)
           RETURNING id`,
          [w.id, name, isDefault, uid(req)],
        )
      ).rows[0];
      await c.query(`INSERT INTO channel_members (channel_id, user_id) VALUES ($1,$2)`, [ch.id, uid(req)]);
    }
    return w;
  });

  res.status(201).json(ws);
}));

r.get('/:wsId', ah(async (req, res) => {
  const role = await requireWorkspaceRole(uid(req), req.params.wsId);
  const ws = await one(`SELECT * FROM workspaces WHERE id = $1`, [req.params.wsId]);
  res.json({ ...ws, my_role: role });
}));

r.patch('/:wsId', ah(async (req, res) => {
  await requireWorkspaceRole(uid(req), req.params.wsId, 'admin');
  const b = z.object({
    name: z.string().min(2).max(60).optional(),
    icon_url: z.string().url().nullable().optional(),
  }).parse(req.body);

  const ws = await one(
    `UPDATE workspaces SET name = COALESCE($2, name), icon_url = COALESCE($3, icon_url) WHERE id = $1 RETURNING *`,
    [req.params.wsId, b.name ?? null, b.icon_url ?? null],
  );
  emitToWorkspace(ws.id, 'workspace.updated', ws);
  res.json(ws);
}));

/** Member directory with live presence. */
r.get('/:wsId/members', ah(async (req, res) => {
  await requireWorkspaceRole(uid(req), req.params.wsId);
  const members = await query(
    `SELECT u.id, u.email, u.full_name, u.display_name, u.avatar_url, u.title, u.status_text, u.status_emoji, wm.role
     FROM workspace_members wm JOIN users u ON u.id = wm.user_id
     WHERE wm.workspace_id = $1 AND wm.deactivated_at IS NULL ORDER BY u.full_name`,
    [req.params.wsId],
  );
  const presence = await getPresence(members.map((m) => m.id));
  res.json(members.map((m) => ({ ...m, presence: presence[m.id] ?? 'offline' })));
}));

r.patch('/:wsId/members/:userId', ah(async (req, res) => {
  await requireWorkspaceRole(uid(req), req.params.wsId, 'admin');
  const b = z.object({
    role: z.enum(['admin', 'member', 'guest']).optional(),
    deactivated: z.boolean().optional(),
  }).parse(req.body);

  const target = await one(
    `SELECT role FROM workspace_members WHERE workspace_id = $1 AND user_id = $2`,
    [req.params.wsId, req.params.userId],
  );
  if (!target) throw notFound('Member not found');
  if (target.role === 'owner') throw badRequest('Owner cannot be changed');

  await query(
    `UPDATE workspace_members SET role = COALESCE($3::workspace_role, role),
     deactivated_at = CASE WHEN $4::boolean IS NULL THEN deactivated_at WHEN $4 THEN now() ELSE NULL END
     WHERE workspace_id = $1 AND user_id = $2`,
    [req.params.wsId, req.params.userId, b.role ?? null, b.deactivated ?? null],
  );

  await query(
    `INSERT INTO audit_log (workspace_id, actor_id, action, target, meta) VALUES ($1,$2,'member.update',$3,$4)`,
    [req.params.wsId, uid(req), req.params.userId, b],
  );
  res.status(204).end();
}));

/** Invite links: share the token by email/WhatsApp; accepting adds the user to the workspace. */
r.post('/:wsId/invites', ah(async (req, res) => {
  await requireWorkspaceRole(uid(req), req.params.wsId, 'admin');
  const b = z.object({
    email: z.string().email().optional(),
    role: z.enum(['admin', 'member', 'guest']).default('member'),
  }).parse(req.body);

  const token = randomToken();
  await query(
    `INSERT INTO invites (workspace_id, email, role, token_hash, invited_by, expires_at)
     VALUES ($1,$2,$3,$4,$5, now() + interval '7 days')`,
    [req.params.wsId, b.email ?? null, b.role, hashToken(token), uid(req)],
  );

  let emailSent = false;
  if (b.email) {
    const ws = await one<{ name: string }>(`SELECT name FROM workspaces WHERE id = $1`, [req.params.wsId]);
    const inviter = await one<{ full_name: string }>(`SELECT full_name FROM users WHERE id = $1`, [uid(req)]);
    const frontendOrigin =
      (process.env.CORS_ORIGINS || '').split(',').map((s) => s.trim()).find((s) => s && s !== '*') ||
      'http://localhost:3000';
    const inviteUrl = `${frontendOrigin.replace(/\/$/, '')}/invite/${token}`;
    try {
      emailSent = await Promise.race([
        sendInviteEmail({
          to: b.email,
          workspaceName: ws?.name || 'Workspace',
          inviterName: inviter?.full_name || 'A teammate',
          inviteUrl,
          role: b.role,
        }),
        new Promise<boolean>((resolve) => setTimeout(() => resolve(false), 4000)),
      ]);
    } catch (err) {
      req.log?.error({ err }, 'Failed to send invite email');
    }
  }

  res.status(201).json({ token, expires_in_days: 7, email_sent: emailSent });
}));

export const inviteRouter = Router();
inviteRouter.post('/:token/accept', requireAuth, ah(async (req, res) => {
  const inv = await one(
    `SELECT * FROM invites WHERE token_hash = $1 AND accepted_at IS NULL AND expires_at > now()`,
    [hashToken(req.params.token)],
  );
  if (!inv) throw notFound('Invite invalid or expired');
  if (inv.email && inv.email.toLowerCase() !== req.user!.email.toLowerCase()) {
    throw badRequest('Invite is for another email');
  }

  const defaults = await tx(async (c) => {
    await c.query(
      `INSERT INTO workspace_members (workspace_id, user_id, role) VALUES ($1,$2,$3)
       ON CONFLICT (workspace_id, user_id) DO UPDATE SET deactivated_at = NULL`,
      [inv.workspace_id, uid(req), inv.role],
    );
    if (inv.email) await c.query(`UPDATE invites SET accepted_at = now() WHERE id = $1`, [inv.id]);
    const chs = await c.query(`SELECT id FROM channels WHERE workspace_id = $1 AND is_default`, [inv.workspace_id]);
    for (const ch of chs.rows) {
      await c.query(`INSERT INTO channel_members (channel_id, user_id) VALUES ($1,$2) ON CONFLICT DO NOTHING`, [
        ch.id,
        uid(req),
      ]);
    }
    return chs.rows.map((x) => x.id as string);
  });

  defaults.forEach((id) => joinUserToChannel(uid(req), id));
  emitToWorkspace(inv.workspace_id, 'member.joined', { user_id: uid(req) });
  res.json({ workspace_id: inv.workspace_id });
}));

export default r;
