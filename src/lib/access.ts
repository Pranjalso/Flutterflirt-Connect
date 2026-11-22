import { one } from './db';
import { forbidden, notFound } from './errors';

export type Role = 'owner' | 'admin' | 'member' | 'guest';
const rank: Record<Role, number> = { guest: 0, member: 1, admin: 2, owner: 3 };

/** Ensures the user belongs to the workspace (optionally with a minimum role). */
export async function requireWorkspaceRole(userId: string, workspaceId: string, min: Role = 'guest') {
  const m = await one<{ role: Role }>(
    `SELECT role FROM workspace_members WHERE workspace_id = $1 AND user_id = $2 AND deactivated_at IS NULL`,
    [workspaceId, userId],
  );
  if (!m) throw notFound('Workspace not found');
  if (rank[m.role] < rank[min]) throw forbidden('Insufficient role');
  return m.role;
}

export interface ChannelRow {
  id: string;
  workspace_id: string;
  name: string | null;
  type: 'public' | 'private' | 'dm' | 'group_dm';
  is_archived: boolean;
}

/**
 * Read access: public channels are readable by any workspace member;
 * private channels and DMs only by channel members.
 */
export async function requireChannelAccess(userId: string, channelId: string, write = false) {
  const ch = await one<ChannelRow>(
    `SELECT id, workspace_id, name, type, is_archived FROM channels WHERE id = $1`,
    [channelId],
  );
  if (!ch) throw notFound('Channel not found');
  await requireWorkspaceRole(userId, ch.workspace_id);
  const member = await one(
    `SELECT 1 FROM channel_members WHERE channel_id = $1 AND user_id = $2`,
    [channelId, userId],
  );
  if (!member && (ch.type !== 'public' || write)) throw forbidden('Not a member of this channel');
  if (write && ch.is_archived) throw forbidden('Channel is archived');
  return ch;
}
