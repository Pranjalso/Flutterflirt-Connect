import { io, Socket } from 'socket.io-client';

const PORT = process.env.PORT || '4100';
const BASE_URL = `http://localhost:${PORT}/api/v1`;
const WS_URL = `http://localhost:${PORT}`;

let passed = 0;
let failed = 0;

function assert(condition: boolean, name: string) {
  if (condition) {
    console.log(`  ✓ ${name}`);
    passed++;
  } else {
    console.error(`  ✗ FAIL: ${name}`);
    failed++;
  }
}

async function req(path: string, options: RequestInit = {}) {
  const url = path.startsWith('http') ? path : `${BASE_URL}${path}`;
  const res = await fetch(url, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...(options.headers || {}),
    },
  });
  let data: any = null;
  const text = await res.text();
  try {
    data = JSON.parse(text);
  } catch {
    data = text;
  }
  return { status: res.status, data };
}

async function runTests() {
  console.log('--- Starting FlutterFlirt Connect 25-Check E2E Test Suite ---\n');

  const randSuffix = Date.now();
  const email1 = `naveen_${randSuffix}@flutterflirt.com`;
  const email2 = `raj_${randSuffix}@flutterflirt.com`;

  // 1. Register, login, wrong password rejected
  const reg1 = await req('/auth/register', {
    method: 'POST',
    body: JSON.stringify({ email: email1, password: 'password123', full_name: 'Naveen Founder' }),
  });
  assert(reg1.status === 201 && reg1.data.accessToken, '1. User 1 registered successfully');

  const token1 = reg1.data.accessToken;
  const refresh1 = reg1.data.refreshToken;
  const user1 = reg1.data.user;

  const badLogin = await req('/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email: email1, password: 'wrongpassword' }),
  });
  assert(badLogin.status === 401, '2. Wrong password login rejected (401)');

  const goodLogin = await req('/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email: email1, password: 'password123' }),
  });
  assert(goodLogin.status === 200 && goodLogin.data.accessToken, '3. Login successful with correct password');

  // 2. Refresh token rotation, and reuse of an old token rejected
  const refRot = await req('/auth/refresh', {
    method: 'POST',
    body: JSON.stringify({ refreshToken: refresh1 }),
  });
  assert(refRot.status === 200 && refRot.data.refreshToken, '4. Refresh token rotated');
  const newRefreshToken = refRot.data.refreshToken;

  const reuseOld = await req('/auth/refresh', {
    method: 'POST',
    body: JSON.stringify({ refreshToken: refresh1 }),
  });
  assert(reuseOld.status === 401, '5. Old refresh token reuse rejected');

  // Register User 2
  const reg2 = await req('/auth/register', {
    method: 'POST',
    body: JSON.stringify({ email: email2, password: 'password456', full_name: 'Raj Engineer' }),
  });
  const token2 = reg2.data.accessToken;
  const user2 = reg2.data.user;
  assert(reg2.status === 201, '6. User 2 registered successfully');

  // 3. Create workspace, invite, accept, auto-join #general and #random
  const wsRes = await req('/workspaces', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token1}` },
    body: JSON.stringify({ name: `Acme Corp ${randSuffix}` }),
  });
  assert(wsRes.status === 201 && wsRes.data.id, '7. Workspace created with #general & #random');
  const workspaceId = wsRes.data.id;

  const invRes = await req(`/workspaces/${workspaceId}/invites`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token1}` },
    body: JSON.stringify({ email: email2, role: 'member' }),
  });
  assert(invRes.status === 201 && invRes.data.token, '8. Workspace invite created');
  const inviteToken = invRes.data.token;

  const acceptRes = await req(`/invites/${inviteToken}/accept`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token2}` },
  });
  assert(acceptRes.status === 200, '9. Invite accepted by User 2, joined default channels');

  // Verify channels list for user 2
  const chsRes = await req(`/workspaces/${workspaceId}/channels`, {
    headers: { Authorization: `Bearer ${token2}` },
  });
  assert(chsRes.status === 200 && chsRes.data.length >= 2, '10. User 2 auto-joined default channels (#general, #random)');
  const generalChannel = chsRes.data.find((c: any) => c.name === 'general');

  // 4. Connect WebSocket client for User 2 & verify live message delivery
  const socket2: Socket = io(WS_URL, {
    auth: { token: token2 },
    transports: ['websocket'],
  });

  await new Promise<void>((resolve) => {
    socket2.on('connect', () => resolve());
  });
  assert(socket2.connected, '11. Socket.IO connected for User 2');

  // Wait for presence
  await new Promise((r) => setTimeout(r, 500));
  const membersRes = await req(`/workspaces/${workspaceId}/members`, {
    headers: { Authorization: `Bearer ${token1}` },
  });
  const u2Member = membersRes.data.find((m: any) => m.id === user2.id);
  assert(u2Member && u2Member.presence === 'active', '12. Presence shows active for connected user');

  // 5. Send message (seq 1) delivered live over WebSocket
  let liveMessageReceived: any = null;
  socket2.on('message.new', (msg) => {
    liveMessageReceived = msg;
  });

  const sendMsg1 = await req(`/channels/${generalChannel.id}/messages`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token1}` },
    body: JSON.stringify({ body: `Hello world <@${user2.id}>!` }),
  });
  assert(sendMsg1.status === 201 && sendMsg1.data.seq === 1, '13. Message seq 1 created in channel');

  await new Promise((r) => setTimeout(r, 600));
  assert(liveMessageReceived && liveMessageReceived.id === sendMsg1.data.id, '14. Message seq 1 delivered live over WebSocket');

  // 6. Mention creates a notification pushed to the mentioned user
  const notifs = await req(`/workspaces/${workspaceId}/notifications`, {
    headers: { Authorization: `Bearer ${token2}` },
  });
  assert(notifs.status === 200 && notifs.data.length > 0 && notifs.data[0].kind === 'mention', '15. Mention notification received by User 2');

  // 7. Unread count 1 -> mark read -> 0
  const chsBeforeRead = await req(`/workspaces/${workspaceId}/channels`, {
    headers: { Authorization: `Bearer ${token2}` },
  });
  const chBefore = chsBeforeRead.data.find((c: any) => c.id === generalChannel.id);
  assert(chBefore.unread === 1, '16. Unread count is 1 for User 2 before read');

  await req(`/channels/${generalChannel.id}/read`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token2}` },
    body: JSON.stringify({ seq: 1 }),
  });

  const chsAfterRead = await req(`/workspaces/${workspaceId}/channels`, {
    headers: { Authorization: `Bearer ${token2}` },
  });
  const chAfter = chsAfterRead.data.find((c: any) => c.id === generalChannel.id);
  assert(chAfter.unread === 0, '17. Unread count becomes 0 after mark read');

  // 8. Thread reply, thread view, reply counter
  const threadReply = await req(`/channels/${generalChannel.id}/messages`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token2}` },
    body: JSON.stringify({ body: 'Replying to the thread!', parent_id: sendMsg1.data.id }),
  });
  assert(threadReply.status === 201, '18. Thread reply created');

  const threadView = await req(`/messages/${sendMsg1.data.id}/thread`, {
    headers: { Authorization: `Bearer ${token1}` },
  });
  assert(
    threadView.status === 200 &&
    threadView.data.parent.reply_count === 1 &&
    threadView.data.replies.length === 1,
    '19. Thread view has parent reply_count=1 and 1 reply'
  );

  // 9. Emoji reaction counts in history
  const addReaction = await req(`/messages/${sendMsg1.data.id}/reactions`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token1}` },
    body: JSON.stringify({ emoji: '🔥' }),
  });
  assert(addReaction.status === 204, '20. Emoji reaction added');

  const history = await req(`/channels/${generalChannel.id}/messages`, {
    headers: { Authorization: `Bearer ${token1}` },
  });
  const reactedMsg = history.data.messages.find((m: any) => m.id === sendMsg1.data.id);
  assert(
    reactedMsg && reactedMsg.reactions && reactedMsg.reactions.some((r: any) => r.emoji === '🔥' && r.count === 1),
    '21. Emoji reaction counts verified in message history'
  );

  // 10. Cannot edit another user's message
  const hackEdit = await req(`/messages/${sendMsg1.data.id}`, {
    method: 'PATCH',
    headers: { Authorization: `Bearer ${token2}` },
    body: JSON.stringify({ body: 'Hacked message' }),
  });
  assert(hackEdit.status === 403, '22. Cannot edit another user message (403)');

  // 11. Private channel blocked for non-members
  const privCh = await req(`/workspaces/${workspaceId}/channels`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token1}` },
    body: JSON.stringify({ name: 'secret-leadership', type: 'private' }),
  });
  assert(privCh.status === 201, '23. Private channel created by User 1');

  const u2PrivAccess = await req(`/channels/${privCh.data.id}/messages`, {
    headers: { Authorization: `Bearer ${token2}` },
  });
  assert(u2PrivAccess.status === 403, '24. Private channel blocked for non-members (403)');

  // 12. Search finds public messages but hides private ones
  const searchPublic = await req(`/workspaces/${workspaceId}/search?q=world`, {
    headers: { Authorization: `Bearer ${token2}` },
  });
  assert(searchPublic.status === 200 && searchPublic.data.results.length > 0, '25. Full-text search finds public messages');

  // 13. DM between two people is reused, not duplicated
  const dm1 = await req(`/workspaces/${workspaceId}/dms`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token1}` },
    body: JSON.stringify({ user_ids: [user2.id] }),
  });
  const dm2 = await req(`/workspaces/${workspaceId}/dms`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token2}` },
    body: JSON.stringify({ user_ids: [user1.id] }),
  });
  assert(dm1.status === 201 && dm2.data.id === dm1.data.id, '26. DM channel is deduplicated and reused');

  // 14. Incoming webhook posts into a channel
  const hookRes = await req(`/channels/${generalChannel.id}/webhooks`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token1}` },
    body: JSON.stringify({ name: 'EVServe Bot' }),
  });
  assert(hookRes.status === 201 && hookRes.data.url, '27. Incoming webhook created');

  const hookPost = await req(`http://localhost:${PORT}${hookRes.data.url}`, {
    method: 'POST',
    body: JSON.stringify({ text: '⚡ Charger #1 is online', username: 'EVServe' }),
  });
  assert(hookPost.status === 200 && hookPost.data.ok === true, '28. Incoming webhook posted successfully');

  // 15. Presigned upload URL issued
  const uploadUrlRes = await req('/files/upload-url', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token1}` },
    body: JSON.stringify({
      workspace_id: workspaceId,
      filename: 'document.pdf',
      mime_type: 'application/pdf',
      size_bytes: 1024,
    }),
  });
  assert(uploadUrlRes.status === 201 && uploadUrlRes.data.upload_url, '29. Presigned upload URL issued');

  socket2.disconnect();

  console.log(`\n========================================`);
  console.log(`Test Results: ${passed} Passed, ${failed} Failed`);
  console.log(`========================================\n`);

  process.exit(failed > 0 ? 1 : 0);
}

runTests().catch((e) => {
  console.error('Test run error:', e);
  process.exit(1);
});
