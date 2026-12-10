import React, { useEffect, useRef, useState } from 'react';
import { io, Socket } from 'socket.io-client';
import {
  Mic,
  MicOff,
  Video,
  VideoOff,
  MonitorUp,
  PhoneOff,
  Copy,
  Check,
  Users,
  UserCheck,
  UserX,
  ArrowLeft,
} from 'lucide-react';
const SOCKET_BASE =
  (import.meta as any).env?.VITE_API_URL?.replace(/\/api\/v1\/?$/, '') ||
  (window.location.hostname === 'localhost' ? 'http://localhost:4100' : window.location.origin);

interface InstantMeetRoomProps {
  roomId: string;
  isHost: boolean;
  autoJoin?: boolean;
  defaultName?: string;
  onExit: () => void;
}

interface PeerInfo {
  id: string;
  name: string;
}

interface JoinRequest {
  requestId: string;
  name: string;
}

export const InstantMeetRoom: React.FC<InstantMeetRoomProps> = ({
  roomId,
  isHost,
  autoJoin = false,
  defaultName = '',
  onExit,
}) => {
  const [displayName, setDisplayName] = useState(defaultName || (isHost ? 'Host' : ''));
  const [stage, setStage] = useState<'prejoin' | 'waiting' | 'in_call' | 'declined' | 'error'>('prejoin');
  const [errorMsg, setErrorMsg] = useState('');
  const [micOn, setMicOn] = useState(true);
  const [camOn, setCamOn] = useState(false);
  const [screenOn, setScreenOn] = useState(false);
  const [copied, setCopied] = useState(false);
  const [peers, setPeers] = useState<PeerInfo[]>([]);
  const [joinRequests, setJoinRequests] = useState<JoinRequest[]>([]);
  const [remoteStreams, setRemoteStreams] = useState<Record<string, MediaStream>>({});
  const [presenterId, setPresenterId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const socketRef = useRef<Socket | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const screenStreamRef = useRef<MediaStream | null>(null);
  const localVideoRef = useRef<HTMLVideoElement | null>(null);
  const pcsRef = useRef<Record<string, RTCPeerConnection>>({});
  const pendingIceRef = useRef<Record<string, RTCIceCandidateInit[]>>({});

  // Keep local <video> srcObject synced whenever stage/camOn/screenOn/presenterId changes
  useEffect(() => {
    const el = localVideoRef.current;
    if (!el) return;
    const targetStream = screenOn ? screenStreamRef.current : localStreamRef.current;
    if (targetStream && el.srcObject !== targetStream) {
      el.srcObject = targetStream;
      el.play().catch(() => {});
    }
  }, [stage, camOn, screenOn, presenterId]);

  // Prevent accidental mobile Back button from leaving the meeting
  useEffect(() => {
    if (stage !== 'in_call') return;
    sessionStorage.setItem('ff_meet_session', JSON.stringify({ roomId, name: displayName, isHost }));
    window.history.pushState({ inMeet: true, roomId }, '', `/?meet=${roomId}`);
    const onPopState = () => {
      window.history.pushState({ inMeet: true, roomId }, '', `/?meet=${roomId}`);
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, [stage, roomId, displayName, isHost]);

  const meetLink = `${window.location.origin}/?meet=${roomId}`;

  useEffect(() => {
    const token = localStorage.getItem('ff_access_token');
    const socket = io(SOCKET_BASE, {
      auth: token ? { token } : { guest: true },
      transports: ['polling', 'websocket'],
    });
    socketRef.current = socket;

    socket.on('meet.created', () => {
      window.history.replaceState({}, '', `/?meet=${roomId}`);
      setStage('in_call');
      setPeers([{ id: socket.id || 'self', name: displayName || 'Host' }]);
    });

    socket.on('meet.join_request', (req: JoinRequest) => {
      setJoinRequests((prev) =>
        prev.some((r) => r.requestId === req.requestId) ? prev : [...prev, req]
      );
    });

    socket.on('meet.join_accepted', async (data: { peers: PeerInfo[] }) => {
      setPeers(data.peers || []);
      setStage('in_call');
      // Initiate WebRTC offers to existing peers
      for (const p of data.peers || []) {
        if (p.id !== socket.id) {
          await createOffer(p.id, socket);
        }
      }
    });

    socket.on('meet.join_declined', () => {
      setStage('declined');
    });

    socket.on('meet.error', (data: { message: string }) => {
      setErrorMsg(data.message || 'Unable to join meeting');
      setStage('error');
    });

    socket.on('meet.peer_joined', (data: { peerId: string; name: string }) => {
      setPeers((prev) =>
        prev.some((p) => p.id === data.peerId) ? prev : [...prev, { id: data.peerId, name: data.name }]
      );
    });

    socket.on('meet.peer_left', (data: { peerId: string }) => {
      setPeers((prev) => prev.filter((p) => p.id !== data.peerId));
      if (pcsRef.current[data.peerId]) {
        pcsRef.current[data.peerId].close();
        delete pcsRef.current[data.peerId];
      }
      setRemoteStreams((prev) => {
        const next = { ...prev };
        delete next[data.peerId];
        return next;
      });
    });

    socket.on('meet.signal', async (data: { fromId: string; signal: any }) => {
      await handleSignal(data.fromId, data.signal, socket);
    });

    if (autoJoin) {
      socket.on('connect', () => {
        ensureMedia(true, false).then(() => {
          socket.emit('meet.request_join', { roomId, name: displayName || 'Member' });
        });
      });
    }

    socket.on('meet.screen_share', (data: { peerId: string; sharing: boolean }) => {
      setPresenterId((prev) => (data.sharing ? data.peerId : prev === data.peerId ? null : prev));
    });

    return () => {
      socket.emit('meet.leave', { roomId });
      socket.disconnect();
      Object.values(pcsRef.current).forEach((pc) => pc.close());
      localStreamRef.current?.getTracks().forEach((t) => t.stop());
    };
  }, [roomId]);

  const getOrCreatePC = (peerId: string, socket: Socket) => {
    if (pcsRef.current[peerId]) return pcsRef.current[peerId];
    const pc = new RTCPeerConnection({
      iceServers: [
        { urls: 'stun:stun.l.google.com:19302' },
        { urls: 'stun:stun1.l.google.com:19302' },
        {
          urls: 'turn:openrelay.metered.ca:80',
          username: 'openrelayproject',
          credential: 'openrelayproject',
        },
        {
          urls: 'turn:openrelay.metered.ca:443',
          username: 'openrelayproject',
          credential: 'openrelayproject',
        },
      ],
    });
    pc.oniceconnectionstatechange = () => {
      if (pc.iceConnectionState === 'failed') {
        pc.restartIce?.();
      }
    };
    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach((track) => {
        pc.addTrack(track, localStreamRef.current!);
      });
    }
    pc.onicecandidate = (e) => {
      if (e.candidate) {
        socket.emit('meet.signal', { targetId: peerId, signal: { candidate: e.candidate } });
      }
    };
    pc.ontrack = (e) => {
      setRemoteStreams((prev) => {
        const existing = prev[peerId];
        const tracks = existing ? [...existing.getTracks()] : [];
        if (!tracks.some((t) => t.id === e.track.id)) {
          tracks.push(e.track);
        }
        return { ...prev, [peerId]: new MediaStream(tracks) };
      });
    };
    pcsRef.current[peerId] = pc;
    return pc;
  };

  const createOffer = async (peerId: string, socket: Socket) => {
    const pc = getOrCreatePC(peerId, socket);
    const offer = await pc.createOffer();
    await pc.setLocalDescription(offer);
    socket.emit('meet.signal', { targetId: peerId, signal: { sdp: pc.localDescription } });
  };

  const handleSignal = async (fromId: string, signal: any, socket: Socket) => {
    const pc = getOrCreatePC(fromId, socket);
    if (signal.sdp) {
      await pc.setRemoteDescription(new RTCSessionDescription(signal.sdp));
      const queued = pendingIceRef.current[fromId] || [];
      delete pendingIceRef.current[fromId];
      for (const cand of queued) {
        await pc.addIceCandidate(new RTCIceCandidate(cand)).catch(() => {});
      }
      if (signal.sdp.type === 'offer') {
        const answer = await pc.createAnswer();
        await pc.setLocalDescription(answer);
        socket.emit('meet.signal', { targetId: fromId, signal: { sdp: pc.localDescription } });
      }
    } else if (signal.candidate) {
      if (pc.remoteDescription) {
        await pc.addIceCandidate(new RTCIceCandidate(signal.candidate)).catch(() => {});
      } else {
        if (!pendingIceRef.current[fromId]) pendingIceRef.current[fromId] = [];
        pendingIceRef.current[fromId].push(signal.candidate);
      }
    }
  };

  const ensureMedia = async (wantAudio: boolean, wantVideo: boolean) => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: wantAudio,
        video: wantVideo,
      });
      localStreamRef.current = stream;
      if (localVideoRef.current && wantVideo) {
        localVideoRef.current.srcObject = stream;
      }
    } catch {
      // Headless or no camera/mic available — continue gracefully
    }
  };

  const handleStartOrAskToJoin = async () => {
    const name = displayName.trim() || (isHost ? 'Host' : 'Guest');
    setDisplayName(name);
    await ensureMedia(micOn, camOn);
    const socket = socketRef.current;
    if (!socket) return;
    if (isHost) {
      socket.emit('meet.create', { roomId, name });
    } else {
      setStage('waiting');
      socket.emit('meet.request_join', { roomId, name });
    }
  };

  const handleRespondJoin = (requestId: string, accepted: boolean) => {
    socketRef.current?.emit('meet.respond_join', { roomId, requestId, accepted });
    setJoinRequests((prev) => prev.filter((r) => r.requestId !== requestId));
  };

  const toggleMic = () => {
    const next = !micOn;
    setMicOn(next);
    localStreamRef.current?.getAudioTracks().forEach((t) => {
      t.enabled = next;
    });
  };

  const toggleCam = async () => {
    const next = !camOn;
    setCamOn(next);
    if (next) {
      try {
        const vidStream = await navigator.mediaDevices.getUserMedia({ video: true });
        const track = vidStream.getVideoTracks()[0];
        if (!localStreamRef.current) localStreamRef.current = new MediaStream();
        localStreamRef.current.addTrack(track);
        if (localVideoRef.current) localVideoRef.current.srcObject = localStreamRef.current;
        for (const [peerId, pc] of Object.entries(pcsRef.current)) {
          pc.addTrack(track, localStreamRef.current!);
          if (socketRef.current) {
            await createOffer(peerId, socketRef.current);
          }
        }
      } catch {
        setCamOn(false);
      }
    } else {
      localStreamRef.current?.getVideoTracks().forEach((t) => {
        t.stop();
        localStreamRef.current?.removeTrack(t);
      });
    }
  };

  const stopScreenShare = async () => {
    screenStreamRef.current?.getTracks().forEach((t) => t.stop());
    screenStreamRef.current = null;
    setScreenOn(false);
    setPresenterId((prev) => (prev === socketRef.current?.id ? null : prev));
    socketRef.current?.emit('meet.screen_share', { roomId, sharing: false });

    let camTrack = localStreamRef.current?.getVideoTracks().find((t) => t.readyState === 'live') || null;
    if (camOn && !camTrack) {
      try {
        const vidStream = await navigator.mediaDevices.getUserMedia({ video: true });
        camTrack = vidStream.getVideoTracks()[0] || null;
        if (camTrack) {
          if (!localStreamRef.current) localStreamRef.current = new MediaStream();
          localStreamRef.current.addTrack(camTrack);
        }
      } catch {
        // ignore
      }
    }

    for (const pc of Object.values(pcsRef.current)) {
      const videoSender = pc.getSenders().find((s) => s.track?.kind === 'video');
      if (videoSender) {
        await videoSender.replaceTrack(camTrack).catch(() => {});
      }
    }
    if (localVideoRef.current) {
      localVideoRef.current.srcObject = localStreamRef.current;
      localVideoRef.current.play().catch(() => {});
    }
  };

  const toggleScreenShare = async () => {
    if (screenOn) {
      await stopScreenShare();
      return;
    }
    if (!navigator.mediaDevices?.getDisplayMedia) {
      setNotice('Screen sharing is not supported on this mobile browser.');
      setTimeout(() => setNotice(null), 3500);
      return;
    }
    try {
      const scr = await navigator.mediaDevices.getDisplayMedia({ video: true });
      const track = scr.getVideoTracks()[0];
      screenStreamRef.current = scr;
      setScreenOn(true);
      setPresenterId(socketRef.current?.id || null);
      socketRef.current?.emit('meet.screen_share', { roomId, sharing: true });
      if (localVideoRef.current) {
        localVideoRef.current.srcObject = scr;
        localVideoRef.current.play().catch(() => {});
      }
      for (const [peerId, pc] of Object.entries(pcsRef.current)) {
        const videoSender = pc.getSenders().find((s) => s.track?.kind === 'video');
        if (videoSender) {
          await videoSender.replaceTrack(track);
        } else {
          pc.addTrack(track, scr);
          if (socketRef.current) {
            await createOffer(peerId, socketRef.current);
          }
        }
      }
      track.onended = () => {
        stopScreenShare();
      };
    } catch {
      setScreenOn(false);
    }
  };

  const copyLink = () => {
    navigator.clipboard?.writeText(meetLink);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  if (stage === 'prejoin') {
    return (
      <div className="min-h-screen bg-[#0F172A] text-white flex flex-col items-center justify-center p-4">
        <div className="w-full max-w-md bg-[#1E293B] border border-slate-700/80 rounded-2xl p-6 shadow-2xl">
          <button
            onClick={onExit}
            className="flex items-center gap-1.5 text-xs text-slate-400 hover:text-white mb-4 cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" /> Back to Home
          </button>
          <h2 className="text-xl font-bold mb-1">
            {isHost ? 'Start Instant Meeting' : 'Ready to join?'}
          </h2>
          <p className="text-xs text-slate-400 mb-5">
            {isHost
              ? 'No sign-in required. Start your meeting and share the link.'
              : 'Enter your name and ask the host to let you in.'}
          </p>

          <label className="block text-xs font-semibold text-slate-300 mb-1.5">Your Name</label>
          <input
            type="text"
            value={displayName}
            onChange={(e) => setDisplayName(e.target.value)}
            placeholder="Enter your name..."
            className="w-full px-3.5 py-2.5 bg-slate-900 border border-slate-700 rounded-xl text-sm text-white outline-none focus:border-indigo-500 mb-4"
          />

          <div className="flex items-center justify-center gap-3 mb-6">
            <button
              onClick={toggleMic}
              className={`p-3 rounded-full border cursor-pointer transition-colors ${
                micOn
                  ? 'bg-slate-800 border-slate-700 text-white hover:bg-slate-700'
                  : 'bg-rose-600 border-rose-500 text-white'
              }`}
              title={micOn ? 'Mute Mic' : 'Unmute Mic'}
            >
              {micOn ? <Mic className="w-5 h-5" /> : <MicOff className="w-5 h-5" />}
            </button>
            <button
              onClick={() => setCamOn((v) => !v)}
              className={`p-3 rounded-full border cursor-pointer transition-colors ${
                camOn
                  ? 'bg-indigo-600 border-indigo-500 text-white'
                  : 'bg-slate-800 border-slate-700 text-white hover:bg-slate-700'
              }`}
              title={camOn ? 'Turn Off Camera' : 'Turn On Camera'}
            >
              {camOn ? <Video className="w-5 h-5" /> : <VideoOff className="w-5 h-5" />}
            </button>
          </div>

          <button
            onClick={handleStartOrAskToJoin}
            className="w-full py-3 bg-emerald-600 hover:bg-emerald-500 text-white font-semibold rounded-xl transition-colors cursor-pointer"
          >
            {isHost ? 'Start Meeting Now' : 'Ask to Join'}
          </button>
        </div>
      </div>
    );
  }

  if (stage === 'waiting') {
    return (
      <div className="min-h-screen bg-[#0F172A] text-white flex flex-col items-center justify-center p-4 text-center">
        <div className="w-12 h-12 rounded-full border-4 border-indigo-500 border-t-transparent animate-spin mb-4" />
        <h2 className="text-xl font-bold mb-2">Asking to be let in...</h2>
        <p className="text-sm text-slate-400 max-w-sm mb-6">
          You&apos;ll join the call as soon as the host admits you.
        </p>
        <button
          onClick={onExit}
          className="px-5 py-2 bg-slate-800 hover:bg-slate-700 rounded-xl text-sm font-medium cursor-pointer"
        >
          Cancel
        </button>
      </div>
    );
  }

  if (stage === 'declined' || stage === 'error') {
    return (
      <div className="min-h-screen bg-[#0F172A] text-white flex flex-col items-center justify-center p-4 text-center">
        <div className="w-14 h-14 rounded-2xl bg-rose-500/15 text-rose-400 flex items-center justify-center mb-4">
          <UserX className="w-7 h-7" />
        </div>
        <h2 className="text-xl font-bold mb-2">
          {stage === 'declined' ? "You weren't admitted to this call" : 'Meeting Unavailable'}
        </h2>
        <p className="text-sm text-slate-400 max-w-sm mb-6">
          {stage === 'declined'
            ? 'The host declined your request to join.'
            : errorMsg || 'This meeting has ended or does not exist.'}
        </p>
        <button
          onClick={onExit}
          className="px-5 py-2.5 bg-indigo-600 hover:bg-indigo-500 rounded-xl text-sm font-semibold cursor-pointer"
        >
          Return to Home
        </button>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 h-[100dvh] w-screen bg-[#0F172A] text-white flex flex-col overflow-hidden">
      {/* Top Bar */}
      <header className="h-14 px-4 border-b border-slate-800 flex items-center justify-between flex-shrink-0">
        <div className="flex items-center gap-2.5">
          <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 animate-pulse" />
          <span className="font-bold text-sm sm:text-base">Instant Meeting</span>
          <span className="text-xs text-slate-400 bg-slate-800 px-2 py-0.5 rounded-full flex items-center gap-1">
            <Users className="w-3 h-3" /> {peers.length}
          </span>
        </div>
        <button
          onClick={copyLink}
          className="flex items-center gap-1.5 px-3 py-1.5 bg-indigo-600 hover:bg-indigo-500 rounded-lg text-xs font-semibold cursor-pointer transition-colors"
        >
          {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
          <span>{copied ? 'Link Copied!' : 'Copy Meeting Link'}</span>
        </button>
      </header>

      {notice && (
        <div className="mx-4 mt-2 px-3 py-2 bg-amber-500/20 border border-amber-500/40 text-amber-200 text-xs rounded-xl text-center">
          {notice}
        </div>
      )}

      {/* Host Admit / Decline Waiting Room Requests */}
      {isHost && joinRequests.length > 0 && (
        <div className="fixed top-16 right-4 z-[100] flex flex-col gap-2 max-w-xs w-full">
          {joinRequests.map((req) => (
            <div
              key={req.requestId}
              className="bg-[#1E293B] border border-indigo-500/50 rounded-2xl p-4 shadow-2xl"
            >
              <p className="text-sm font-semibold mb-1">Someone wants to join this call</p>
              <p className="text-xs text-slate-300 mb-3">{req.name}</p>
              <div className="flex items-center justify-end gap-2">
                <button
                  onClick={() => handleRespondJoin(req.requestId, false)}
                  className="px-3 py-1.5 bg-slate-700 hover:bg-rose-600 text-xs font-semibold rounded-lg flex items-center gap-1 cursor-pointer transition-colors"
                >
                  <UserX className="w-3.5 h-3.5" /> Decline
                </button>
                <button
                  onClick={() => handleRespondJoin(req.requestId, true)}
                  className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold rounded-lg flex items-center gap-1 cursor-pointer transition-colors"
                >
                  <UserCheck className="w-3.5 h-3.5" /> Admit
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Video Grid / Google Meet Spotlight Stage */}
      {presenterId ? (
        <main className="flex-1 p-3 flex flex-col lg:flex-row gap-3 overflow-hidden min-h-0">
          {/* Main Presenter Stage */}
          <div className="flex-1 min-h-0 relative bg-black border border-slate-700/80 rounded-2xl flex items-center justify-center overflow-hidden">
            {presenterId === socketRef.current?.id ? (
              <video
                ref={localVideoRef}
                autoPlay
                muted
                playsInline
                className="w-full h-full object-contain"
              />
            ) : remoteStreams[presenterId] ? (
              <video
                autoPlay
                playsInline
                onLoadedMetadata={(e) => {
                  (e.currentTarget as HTMLVideoElement).play().catch(() => {});
                }}
                ref={(el) => {
                  const s = remoteStreams[presenterId];
                  if (el && s && el.srcObject !== s) el.srcObject = s;
                }}
                className="w-full h-full object-contain"
              />
            ) : (
              <div className="text-slate-400 text-sm">Loading presentation...</div>
            )}
            <span className="absolute bottom-3 left-3 px-3 py-1 bg-black/70 rounded-lg text-xs font-semibold flex items-center gap-1.5">
              <MonitorUp className="w-3.5 h-3.5 text-indigo-400" />
              {presenterId === socketRef.current?.id
                ? `${displayName} (You) are presenting`
                : `${peers.find((p) => p.id === presenterId)?.name || 'Participant'} is presenting`}
            </span>
          </div>

          {/* Filmstrip */}
          <div className="lg:w-64 flex lg:flex-col gap-3 overflow-x-auto lg:overflow-y-auto flex-shrink-0">
            {presenterId !== socketRef.current?.id && (
              <div className="w-44 lg:w-full relative bg-[#1E293B] border border-slate-700/80 rounded-2xl aspect-video flex flex-col items-center justify-center overflow-hidden flex-shrink-0">
                {camOn ? (
                  <video
                    ref={localVideoRef}
                    autoPlay
                    muted
                    playsInline
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="w-12 h-12 rounded-xl bg-indigo-600 flex items-center justify-center text-lg font-bold">
                    {(displayName || 'Y')[0].toUpperCase()}
                  </div>
                )}
                <span className="absolute bottom-2 left-2 px-2 py-0.5 bg-black/60 rounded-md text-[11px] font-medium">
                  {displayName} (You)
                </span>
              </div>
            )}
            {peers
              .filter((p) => p.id !== socketRef.current?.id && p.id !== presenterId)
              .map((peer) => {
                const stream = remoteStreams[peer.id];
                return (
                  <div
                    key={peer.id}
                    className="w-44 lg:w-full relative bg-[#1E293B] border border-slate-700/80 rounded-2xl aspect-video flex flex-col items-center justify-center overflow-hidden flex-shrink-0"
                  >
                    {stream ? (
                      <video
                        autoPlay
                        playsInline
                        onLoadedMetadata={(e) => {
                          (e.currentTarget as HTMLVideoElement).play().catch(() => {});
                        }}
                        ref={(el) => {
                          if (el && el.srcObject !== stream) el.srcObject = stream;
                        }}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <div className="w-12 h-12 rounded-xl bg-emerald-600 flex items-center justify-center text-lg font-bold">
                        {(peer.name || 'G')[0].toUpperCase()}
                      </div>
                    )}
                    <span className="absolute bottom-2 left-2 px-2 py-0.5 bg-black/60 rounded-md text-[11px] font-medium">
                      {peer.name}
                    </span>
                  </div>
                );
              })}
          </div>
        </main>
      ) : (
        <main
          className={`flex-1 p-4 overflow-y-auto grid gap-4 place-content-center ${
            peers.length <= 1
              ? 'grid-cols-1 max-w-3xl mx-auto w-full'
              : peers.length === 2
              ? 'grid-cols-1 sm:grid-cols-2'
              : 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3'
          }`}
        >
          {/* Local Tile */}
          <div className="relative bg-[#1E293B] border border-slate-700/80 rounded-2xl aspect-video flex flex-col items-center justify-center overflow-hidden">
            {camOn || screenOn ? (
              <video
                ref={localVideoRef}
                autoPlay
                muted
                playsInline
                className="w-full h-full object-cover"
              />
            ) : (
              <div className="w-16 h-16 rounded-2xl bg-indigo-600 flex items-center justify-center text-2xl font-bold">
                {(displayName || 'Y')[0].toUpperCase()}
              </div>
            )}
            <span className="absolute bottom-3 left-3 px-2.5 py-1 bg-black/60 rounded-lg text-xs font-medium">
              {displayName} (You)
            </span>
          </div>

          {/* Remote Tiles */}
          {peers
            .filter((p) => p.id !== socketRef.current?.id)
            .map((peer) => {
              const stream = remoteStreams[peer.id];
              const hasVideo = !!stream?.getVideoTracks().some((t) => t.readyState === 'live');
              return (
                <div
                  key={peer.id}
                  className="relative bg-[#1E293B] border border-slate-700/80 rounded-2xl aspect-video flex flex-col items-center justify-center overflow-hidden"
                >
                  {stream && (
                    <audio
                      autoPlay
                      playsInline
                      ref={(el) => {
                        if (el && el.srcObject !== stream) {
                          el.srcObject = stream;
                          el.play().catch(() => {});
                        }
                      }}
                    />
                  )}
                  {hasVideo && stream ? (
                    <video
                      autoPlay
                      playsInline
                      muted
                      onLoadedMetadata={(e) => {
                        (e.currentTarget as HTMLVideoElement).play().catch(() => {});
                      }}
                      ref={(el) => {
                        if (el && el.srcObject !== stream) {
                          el.srcObject = stream;
                          el.play().catch(() => {});
                        }
                      }}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <div className="w-16 h-16 rounded-2xl bg-emerald-600 flex items-center justify-center text-2xl font-bold">
                      {(peer.name || 'G')[0].toUpperCase()}
                    </div>
                  )}
                  <span className="absolute bottom-3 left-3 px-2.5 py-1 bg-black/60 rounded-lg text-xs font-medium">
                    {peer.name}
                  </span>
                </div>
              );
            })}
        </main>
      )}

      {/* Bottom Controls */}
      <footer className="h-20 border-t border-slate-800 px-4 flex items-center justify-center gap-3 flex-shrink-0">
        <button
          onClick={toggleMic}
          className={`p-3.5 rounded-full cursor-pointer transition-colors ${
            micOn ? 'bg-slate-800 hover:bg-slate-700' : 'bg-rose-600 hover:bg-rose-500'
          }`}
          title={micOn ? 'Mute Mic' : 'Unmute Mic'}
        >
          {micOn ? <Mic className="w-5 h-5" /> : <MicOff className="w-5 h-5" />}
        </button>
        <button
          onClick={toggleCam}
          className={`p-3.5 rounded-full cursor-pointer transition-colors ${
            camOn ? 'bg-indigo-600 hover:bg-indigo-500' : 'bg-slate-800 hover:bg-slate-700'
          }`}
          title={camOn ? 'Turn Off Camera' : 'Turn On Camera'}
        >
          {camOn ? <Video className="w-5 h-5" /> : <VideoOff className="w-5 h-5" />}
        </button>
        <button
          onClick={toggleScreenShare}
          className={`p-3.5 rounded-full cursor-pointer transition-colors ${
            screenOn ? 'bg-indigo-600 hover:bg-indigo-500' : 'bg-slate-800 hover:bg-slate-700'
          }`}
          title="Share Screen"
        >
          <MonitorUp className="w-5 h-5" />
        </button>
        <button
          onClick={() => {
            sessionStorage.removeItem('ff_meet_session');
            socketRef.current?.emit('meet.leave', { roomId });
            onExit();
          }}
          className="px-5 py-3 rounded-full bg-rose-600 hover:bg-rose-500 font-semibold text-sm flex items-center gap-2 cursor-pointer"
        >
          <PhoneOff className="w-4 h-4" /> Leave
        </button>
      </footer>
    </div>
  );
};
