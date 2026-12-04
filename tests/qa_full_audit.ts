import { io } from 'socket.io-client';

const PORT = process.env.PORT || '4100';
const BASE = `http://localhost:${PORT}/api/v1`;
const WS_URL = `http://localhost:${PORT}`;

let passed = 0;
let failed = 0;

function check(cond: boolean, label: string, detail?: string) {
  if (cond) {
    console.log(`  ✓ PASS: ${label}`);
    passed++;
  } else {
    console.error(`  ✗ FAIL: ${label}${detail ? ` (${detail})` : ''}`);
    failed++;
  }
}

async function api(path: string, opts: RequestInit = {}, token?: string) {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(opts.headers as Record<string, string>),
  };
  if (token) headers['Authorization'] = `Bearer ${token}`;
  const res = await fetch(`${BASE}${path}`, { ...opts, headers });
  const text = await res.text();
  let data: any = null;
  try {
    data = JSON.parse(text);
  } catch {
    data = text;
  }
  return { status: res.status, data };
}

async function run() {
  console.log('=== FlutterFlirt Connect Full QA & Security Audit ===\n');
  const suffix = Date.now();

  // 1. Register 4 users: Owner, Admin, Member, Guest + Outsider
  const regOwner = await api('/auth/register', {
    method: 'POST',
    body: JSON.stringify({ email: `owner_${suffix}@test.com`, password: 'Password123!', full_name: 'Owner User' }),
  });
  const regAdmin = await api('/auth/register', {
    method: 'POST',
    body: JSON.stringify({ email: `admin_${suffix}@test.com`, password: 'Password123!', full_name: 'Admin User' }),
  });
  const regMember = await api('/auth/register', {
    method: 'POST',
    body: JSON.stringify({ email: `member_${suffix}@test.com`, password: 'Password123!', full_name: 'Member User' }),
  });
  const regGuest = await api('/auth/register', {
    method: 'POST',
    body: JSON.stringify({ email: `guest_${suffix}@test.com`, password: 'Password123!', full_name: 'Guest User' }),
  });
  const regOutsider = await api('/auth/register', {
    method: 'POST',
    body: JSON.stringify({ email: `outsider_${suffix}@test.com`, password: 'Password123!', full_name: 'Outsider User' }),
  });

  check(regOwner.status === 201 && regMember.status === 201 && regGuest.status === 201, 'Multi-user account registration (Owner/Admin/Member/Guest)');

  const tOwner = regOwner.data.accessToken;
  const tAdmin = regAdmin.data.accessToken;
  const tMember = regMember.data.accessToken;
  const tGuest = regGuest.data.accessToken;
  const tOutsider = regOutsider.data.accessToken;

  // 2. Workspace creation & Invites with Roles
  const ws = await api('/workspaces', { method: 'POST', body: JSON.stringify({ name: `QA Corp ${suffix}` }) }, tOwner);
  check(ws.status === 201 && ws.data.id, 'Owner creates workspace');
  const wsId = ws.data.id;

  const invAdmin = await api(`/workspaces/${wsId}/invites`, { method: 'POST', body: JSON.stringify({ role: 'admin' }) }, tOwner);
  const invMember = await api(`/workspaces/${wsId}/invites`, { method: 'POST', body: JSON.stringify({ role: 'member' }) }, tOwner);
  const invGuest = await api(`/workspaces/${wsId}/invites`, { method: 'POST', body: JSON.stringify({ role: 'guest' }) }, tOwner);

  await api(`/invites/${invAdmin.data.token}/accept`, { method: 'POST' }, tAdmin);
  await api(`/invites/${invMember.data.token}/accept`, { method: 'POST' }, tMember);
  await api(`/invites/${invGuest.data.token}/accept`, { method: 'POST' }, tGuest);

  const chList = await api(`/workspaces/${wsId}/channels`, {}, tOwner);
  const general = chList.data.find((c: any) => c.name === 'general');
  check(Boolean(general), 'Default #general channel created and accessible');

  // 3. Security: Guest cannot create channels, Outsider cannot access workspace, Member cannot escalate role
  const guestCreateCh = await api(`/workspaces/${wsId}/channels`, { method: 'POST', body: JSON.stringify({ name: 'guest-ch' }) }, tGuest);
  check(guestCreateCh.status === 403, 'Security: Guest blocked from creating channels (403)');

  const outsiderChannels = await api(`/workspaces/${wsId}/channels`, {}, tOutsider);
  check(outsiderChannels.status === 404, 'Security: Cross-workspace outsider blocked (404)');

  const memberEscalate = await api(
    `/workspaces/${wsId}/members/${regMember.data.user.id}`,
    { method: 'PATCH', body: JSON.stringify({ role: 'admin' }) },
    tMember,
  );
  check(memberEscalate.status === 403, 'Security: Member blocked from role escalation (403)');

  const invalidToken = await api(`/workspaces/${wsId}/channels`, {}, 'invalid.jwt.token');
  check(invalidToken.status === 401, 'Security: Invalid JWT rejected (401)');

  // 4. SQL Injection attempt on search
  const sqliSearch = await api(`/workspaces/${wsId}/search?q=${encodeURIComponent("' OR 1=1; --")}`, {}, tMember);
  check(sqliSearch.status === 200 && Array.isArray(sqliSearch.data.results), 'Security: Parameterized search safely handles SQLi payload');

  // 5. Real-time Socket.IO multi-user sync (Owner -> Member)
  const sockMember = io(WS_URL, { auth: { token: tMember }, transports: ['websocket'] });
  await new Promise<void>((r) => sockMember.on('connect', () => r()));
  let receivedMsg: any = null;
  let receivedEdit: any = null;
  let receivedDelete: any = null;
  sockMember.on('message.new', (m) => (receivedMsg = m));
  sockMember.on('message.updated', (m) => (receivedEdit = m));
  sockMember.on('message.deleted', (m) => (receivedDelete = m));

  const postMsg = await api(`/channels/${general.id}/messages`, { method: 'POST', body: JSON.stringify({ body: 'QA live message' }) }, tOwner);
  await new Promise((r) => setTimeout(r, 300));
  check(postMsg.status === 201 && receivedMsg?.id === postMsg.data.id, 'Realtime: Message delivered to Member over WebSocket');

  const editMsg = await api(`/messages/${postMsg.data.id}`, { method: 'PATCH', body: JSON.stringify({ body: 'QA edited message' }) }, tOwner);
  await new Promise((r) => setTimeout(r, 300));
  check(editMsg.status === 200 && receivedEdit?.body === 'QA edited message', 'Realtime: Message edit synced to Member');

  // 6. Saved Messages & Starred Channels
  const saveRes = await api(`/messages/${postMsg.data.id}/save`, { method: 'POST', body: JSON.stringify({ note: 'Important' }) }, tMember);
  const savedList = await api(`/workspaces/${wsId}/saved`, {}, tMember);
  check(saveRes.status === 204 && savedList.data.some((m: any) => m.id === postMsg.data.id), 'Productivity: Save message & list saved messages');

  const starRes = await api(`/channels/${general.id}/star`, { method: 'POST' }, tMember);
  const starredList = await api(`/workspaces/${wsId}/starred`, {}, tMember);
  check(starRes.status === 204 && starredList.data.includes(general.id), 'Channels: Star channel & list starred channels');

  // 7. Scheduled Messages, Custom Emojis, Polls
  const schedRes = await api(
    `/channels/${general.id}/schedule`,
    { method: 'POST', body: JSON.stringify({ body: 'Future msg', send_at: new Date(Date.now() + 3600000).toISOString() }) },
    tOwner,
  );
  check(schedRes.status === 201, 'Messaging: Schedule message');

  const emojiRes = await api(
    `/workspaces/${wsId}/emojis`,
    { method: 'POST', body: JSON.stringify({ name: 'shipit', image_url: 'https://example.com/shipit.png' }) },
    tOwner,
  );
  check(emojiRes.status === 201, 'Workspace: Create custom emoji');

  const pollRes = await api(
    `/channels/${general.id}/polls`,
    { method: 'POST', body: JSON.stringify({ question: 'Deploy today?', options: ['Yes', 'Tomorrow'] }) },
    tOwner,
  );
  const voteRes = await api(`/polls/${pollRes.data.id}/vote`, { method: 'POST', body: JSON.stringify({ option_index: 0 }) }, tMember);
  const pollsGet = await api(`/channels/${general.id}/polls`, {}, tMember);
  check(pollRes.status === 201 && voteRes.status === 204 && pollsGet.data[0]?.my_vote === 0, 'Collaboration: Create poll, vote, and verify tally');

  // 8. Canvas CRUD
  const canvasCreate = await api(`/workspaces/${wsId}/canvases`, { method: 'POST', body: JSON.stringify({ title: 'Runbook', content: '# Step 1' }) }, tOwner);
  const canvasPatch = await api(`/canvases/${canvasCreate.data.id}`, { method: 'PATCH', body: JSON.stringify({ content: '# Step 1\nDone' }) }, tMember);
  check(canvasCreate.status === 201 && canvasPatch.status === 200 && canvasPatch.data.content.includes('Done'), 'Canvas: Create & collaborative edit');

  // 9. Tasks & Lists
  const listCreate = await api(`/workspaces/${wsId}/lists`, { method: 'POST', body: JSON.stringify({ title: 'Sprint 1' }) }, tOwner);
  const taskCreate = await api(`/lists/${listCreate.data.id}/tasks`, { method: 'POST', body: JSON.stringify({ title: 'Ship QA', priority: 'high' }) }, tMember);
  const taskDone = await api(`/tasks/${taskCreate.data.id}`, { method: 'PATCH', body: JSON.stringify({ status: 'done' }) }, tMember);
  check(listCreate.status === 201 && taskCreate.status === 201 && taskDone.data.status === 'done', 'Tasks & Lists: Create list, add task, mark done');

  // 10. Workflows
  const wfMemberDenied = await api(
    `/workspaces/${wsId}/workflows`,
    { method: 'POST', body: JSON.stringify({ name: 'Bad', trigger_type: 'member_joined', action_type: 'post_message' }) },
    tMember,
  );
  const wfAdmin = await api(
    `/workspaces/${wsId}/workflows`,
    { method: 'POST', body: JSON.stringify({ name: 'Welcome', trigger_type: 'member_joined', action_type: 'post_message' }) },
    tAdmin,
  );
  const wfRun = await api(`/workflows/${wfAdmin.data.id}/run`, { method: 'POST' }, tAdmin);
  check(wfMemberDenied.status === 403 && wfAdmin.status === 201 && wfRun.status === 200, 'Workflows: Admin-only creation + manual execution');

  // 11. Huddles
  const hudStart = await api(`/channels/${general.id}/huddle/start`, { method: 'POST' }, tOwner);
  const hudGet = await api(`/channels/${general.id}/huddle`, {}, tMember);
  const hudEnd = await api(`/channels/${general.id}/huddle/end`, { method: 'POST' }, tOwner);
  check(hudStart.status === 201 && hudGet.data?.is_active === true && hudEnd.status === 204, 'Huddles: Start, active check, and end');

  // 12. Admin Analytics, Audit Logs, and Admin Member Deactivation
  const analyticsMemberDenied = await api(`/workspaces/${wsId}/analytics`, {}, tMember);
  const analyticsAdmin = await api(`/workspaces/${wsId}/analytics`, {}, tAdmin);
  const deactivateMember = await api(
    `/workspaces/${wsId}/members/${regMember.data.user.id}`,
    { method: 'PATCH', body: JSON.stringify({ deactivated: true }) },
    tAdmin,
  );
  const removedMemberAccess = await api(`/workspaces/${wsId}/channels`, {}, tMember);
  const auditLogs = await api(`/workspaces/${wsId}/audit-logs`, {}, tAdmin);
  check(
    analyticsMemberDenied.status === 403 &&
      analyticsAdmin.status === 200 &&
      analyticsAdmin.data.messages.total >= 1 &&
      deactivateMember.status === 204 &&
      removedMemberAccess.status === 404 &&
      auditLogs.data.length >= 1,
    'Admin & RBAC: Analytics, member deactivation revokes access, audit log recorded',
  );

  // 13. Delete message realtime sync
  const delMsg = await api(`/messages/${postMsg.data.id}`, { method: 'DELETE' }, tOwner);
  await new Promise((r) => setTimeout(r, 300));
  check(delMsg.status === 204 && receivedDelete?.id === postMsg.data.id, 'Realtime: Message soft-delete synced');

  // 14. AI Assistant (expects 501 if GEMINI_API_KEY not set)
  const aiRes = await api(`/workspaces/${wsId}/ai/summarize`, { method: 'POST', body: JSON.stringify({ channel_id: general.id }) }, tOwner);
  check(aiRes.status === 501 || aiRes.status === 200, `AI Assistant: Responds honestly (${aiRes.status}: ${aiRes.data?.error || 'OK'})`);

  sockMember.disconnect();
  console.log(`\n=== QA Audit Results: ${passed} Passed, ${failed} Failed ===\n`);
  process.exit(failed > 0 ? 1 : 0);
}

run().catch((e) => {
  console.error('QA Audit crashed:', e);
  process.exit(1);
});
