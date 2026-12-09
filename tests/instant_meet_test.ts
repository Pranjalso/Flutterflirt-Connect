import { io, Socket } from 'socket.io-client';
import assert from 'node:assert/strict';

const SOCKET_URL = 'http://localhost:4100';

function connectGuest(): Promise<Socket> {
  return new Promise((resolve, reject) => {
    const s = io(SOCKET_URL, {
      auth: { guest: true },
      transports: ['polling', 'websocket'],
    });
    s.on('connect', () => resolve(s));
    s.on('connect_error', (err) => reject(err));
  });
}

function waitFor<T = any>(socket: Socket, event: string, timeoutMs = 5000): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`Timeout waiting for ${event}`)), timeoutMs);
    socket.once(event, (data: T) => {
      clearTimeout(timer);
      resolve(data);
    });
  });
}

async function main() {
  const roomId = `test_${Math.random().toString(36).slice(2, 8)}`;
  const host = await connectGuest();
  const guest1 = await connectGuest();
  const guest2 = await connectGuest();
  const guest3 = await connectGuest();

  try {
    // 1. Host creates room
    const createdP = waitFor(host, 'meet.created');
    host.emit('meet.create', { roomId, name: 'Host Pranjal' });
    const created = await createdP;
    assert.equal(created.roomId, roomId);
    console.log('✅ 1. Host created meeting:', roomId);

    // 2. Guest 1 requests to join -> Host admits
    const req1P = waitFor(host, 'meet.join_request');
    guest1.emit('meet.request_join', { roomId, name: 'Guest 1' });
    const req1 = await req1P;
    assert.equal(req1.name, 'Guest 1');

    const acc1P = waitFor(guest1, 'meet.join_accepted');
    const hostPeer1P = waitFor(host, 'meet.peer_joined');
    host.emit('meet.respond_join', { roomId, requestId: req1.requestId, accepted: true });
    const [acc1, hostPeer1] = await Promise.all([acc1P, hostPeer1P]);
    assert.equal(acc1.peers.length, 2);
    assert.equal(hostPeer1.name, 'Guest 1');
    console.log('✅ 2. Guest 1 admitted (2 participants)');

    // 3. Guest 2 requests to join -> Host admits (3-user mesh)
    const req2P = waitFor(host, 'meet.join_request');
    guest2.emit('meet.request_join', { roomId, name: 'Guest 2' });
    const req2 = await req2P;
    assert.equal(req2.name, 'Guest 2');

    const acc2P = waitFor(guest2, 'meet.join_accepted');
    const hostPeer2P = waitFor(host, 'meet.peer_joined');
    const g1Peer2P = waitFor(guest1, 'meet.peer_joined');
    host.emit('meet.respond_join', { roomId, requestId: req2.requestId, accepted: true });
    const [acc2, hostPeer2, g1Peer2] = await Promise.all([acc2P, hostPeer2P, g1Peer2P]);
    assert.equal(acc2.peers.length, 3);
    assert.equal(hostPeer2.name, 'Guest 2');
    assert.equal(g1Peer2.name, 'Guest 2');
    console.log('✅ 3. Guest 2 admitted (3 participants across all peers)');

    // 4. Guest 3 requests to join -> Host declines
    const req3P = waitFor(host, 'meet.join_request');
    guest3.emit('meet.request_join', { roomId, name: 'Guest 3' });
    const req3 = await req3P;
    const dec3P = waitFor(guest3, 'meet.join_declined');
    host.emit('meet.respond_join', { roomId, requestId: req3.requestId, accepted: false });
    await dec3P;
    console.log('✅ 4. Guest 3 declined cleanly');

    // 5. WebRTC signaling relay (offer + answer)
    const offerP = waitFor(guest1, 'meet.signal');
    host.emit('meet.signal', { targetId: guest1.id, signal: { sdp: { type: 'offer', sdp: 'v=0' } } });
    const offer = await offerP;
    assert.equal(offer.fromId, host.id);
    assert.equal(offer.signal.sdp.type, 'offer');

    const answerP = waitFor(host, 'meet.signal');
    guest1.emit('meet.signal', { targetId: host.id, signal: { sdp: { type: 'answer', sdp: 'v=0' } } });
    const answer = await answerP;
    assert.equal(answer.fromId, guest1.id);
    assert.equal(answer.signal.sdp.type, 'answer');
    console.log('✅ 5. WebRTC SDP offer/answer signaling relayed');

    // 6. Guest 2 leaves -> Host & Guest 1 notified
    const leftHostP = waitFor(host, 'meet.peer_left');
    const leftG1P = waitFor(guest1, 'meet.peer_left');
    guest2.emit('meet.leave', { roomId });
    const [leftHost, leftG1] = await Promise.all([leftHostP, leftG1P]);
    assert.equal(leftHost.peerId, guest2.id);
    assert.equal(leftG1.peerId, guest2.id);
    console.log('✅ 6. Guest 2 leave notified to all remaining peers');

    console.log('\n🎉 ALL 6 MULTI-USER GOOGLE MEET TESTS PASSED!');
  } finally {
    host.disconnect();
    guest1.disconnect();
    guest2.disconnect();
    guest3.disconnect();
  }
}

main().catch((err) => {
  console.error('❌ Test failed:', err);
  process.exit(1);
});
