"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.requireWorkspaceRole = requireWorkspaceRole;
exports.requireChannelAccess = requireChannelAccess;
const db_1 = require("./db");
const errors_1 = require("./errors");
const rank = { guest: 0, member: 1, admin: 2, owner: 3 };
/** Ensures the user belongs to the workspace (optionally with a minimum role). */
async function requireWorkspaceRole(userId, workspaceId, min = 'guest') {
    const m = await (0, db_1.one)(`SELECT role FROM workspace_members WHERE workspace_id = $1 AND user_id = $2 AND deactivated_at IS NULL`, [workspaceId, userId]);
    if (!m)
        throw (0, errors_1.notFound)('Workspace not found');
    if (rank[m.role] < rank[min])
        throw (0, errors_1.forbidden)('Insufficient role');
    return m.role;
}
/**
 * Read access: public channels are readable by any workspace member;
 * private channels and DMs only by channel members.
 */
async function requireChannelAccess(userId, channelId, write = false) {
    const ch = await (0, db_1.one)(`SELECT id, workspace_id, name, type, is_archived FROM channels WHERE id = $1`, [channelId]);
    if (!ch)
        throw (0, errors_1.notFound)('Channel not found');
    await requireWorkspaceRole(userId, ch.workspace_id);
    const member = await (0, db_1.one)(`SELECT 1 FROM channel_members WHERE channel_id = $1 AND user_id = $2`, [channelId, userId]);
    if (!member && (ch.type !== 'public' || write))
        throw (0, errors_1.forbidden)('Not a member of this channel');
    if (write && ch.is_archived)
        throw (0, errors_1.forbidden)('Channel is archived');
    return ch;
}
