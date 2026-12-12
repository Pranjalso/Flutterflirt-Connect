import React, { useEffect, useRef, useState } from 'react';
import { io, Socket } from 'socket.io-client';
import {
  Room,
  RoomEvent,
  Track,
  RemoteParticipant,
  LocalVideoTrack,
  RemoteVideoTrack,
  RemoteAudioTrack,
} from 'livekit-client';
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
  Hand,
  Smile,
  MessageSquare,
  Send,
  X,
  Pin,
  PinOff,
  Captions,
} from 'lucide-react';

const API_BASE =
  (import.meta as any).env?.VITE_API_URL ||
  (window.location.hostname === 'localhost' ? 'http://localhost:4100/api/v1' : `${window.location.origin}/api/v1`);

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

interface LkRemotePeer {
  identity: string;
  name: string;
  videoTrack: RemoteVideoTrack | null;
  audioTrack: RemoteAudioTrack | null;
  isScreenShare: boolean;
}

export const InstantMeetRoom: React.FC<InstantMeetRoomProps> = ({
  roomId,
  isHost,
  autoJoin = false,
  defaultName = '',
  onExit,
}) => {
  const savedSession = (() => {
    try {
      const raw = sessionStorage.getItem('ff_meet_session');
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      return parsed?.roomId === roomId ? parsed : null;
    } catch {
      return null;
    }
  })();

  const [displayName, setDisplayName] = useState(
    savedSession?.name || defaultName || (isHost ? 'Host' : '')
  );
  const [stage, setStage] = useState<'prejoin' | 'waiting' | 'in_call' | 'declined' | 'error'>(
    savedSession ? 'in_call' : 'prejoin'
  );
  const [errorMsg, setErrorMsg] = useState('');
  const [micOn, setMicOn] = useState(true);
  const [camOn, setCamOn] = useState(false);
  const [screenOn, setScreenOn] = useState(false);
  const [copied, setCopied] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [peers, setPeers] = useState<PeerInfo[]>([]);
  const [joinRequests, setJoinRequests] = useState<JoinRequest[]>([]);
  const [lkPeers, setLkPeers] = useState<LkRemotePeer[]>([]);
  const [handRaised, setHandRaised] = useState(false);
  const [raisedHands, setRaisedHands] = useState<Record<string, boolean>>({});
  const [showReactions, setShowReactions] = useState(false);
  const [floatingReactions, setFloatingReactions] = useState<
    Array<{ id: number; emoji: string; name: string }>
  >([]);
  const [chatOpen, setChatOpen] = useState(false);
  const [peopleOpen, setPeopleOpen] = useState(false);
  const [showLeaveModal, setShowLeaveModal] = useState(false);
  const [pinnedId, setPinnedId] = useState<string | null>(null);
  const [activeSpeakers, setActiveSpeakers] = useState<Record<string, boolean>>({});
  const [captionsOn, setCaptionsOn] = useState(false);
  const [targetLang, setTargetLang] = useState('English');
  const [showLangMenu, setShowLangMenu] = useState(false);
  const [captionLine, setCaptionLine] = useState<{ sender: string; text: string } | null>(null);
  const [unreadChat, setUnreadChat] = useState(0);
  const [chatInput, setChatInput] = useState('');
  const [chatMessages, setChatMessages] = useState<
    Array<{ id: string; sender: string; text: string; time: string }>
  >([]);

  const playChime = (freq = 523.25) => {
    try {
      const ctx = new (window.AudioContext || (window as any).webkitAudioContext)();
      const now = ctx.currentTime;
      [freq, freq * 1.25].forEach((f, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(f, now + idx * 0.08);
        gain.gain.setValueAtTime(0.0001, now + idx * 0.08);
        gain.gain.linearRampToValueAtTime(0.045, now + idx * 0.08 + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.08 + 0.35);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now + idx * 0.08);
        osc.stop(now + idx * 0.08 + 0.36);
      });
    } catch {
      // ignore audio context restrictions
    }
  };

  const socketRef = useRef<Socket | null>(null);
  const roomRef = useRef<Room | null>(null);
  const localVideoRef = useRef<HTMLVideoElement | null>(null);
  const screenVideoRef = useRef<HTMLVideoElement | null>(null);

  const meetLink = `${window.location.origin}/meet/${roomId}`;

  // Prevent accidental mobile Back button from leaving the meeting
  useEffect(() => {
    if (stage !== 'in_call') return;
    sessionStorage.setItem('ff_meet_session', JSON.stringify({ roomId, name: displayName, isHost }));
    window.history.pushState({ inMeet: true, roomId }, '', `/meet/${roomId}`);
    const onPopState = () => {
      window.history.pushState({ inMeet: true, roomId }, '', `/meet/${roomId}`);
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, [stage, roomId, displayName, isHost]);

  // Socket.IO for Waiting Room (Ask to Join / Admit / Decline)
  useEffect(() => {
    const token = localStorage.getItem('ff_access_token');
    const socket = io(SOCKET_BASE, {
      auth: token ? { token } : { guest: true },
      transports: ['polling', 'websocket'],
    });
    socketRef.current = socket;

    socket.on('meet.created', () => {
      window.history.replaceState({}, '', `/meet/${roomId}`);
      setStage('in_call');
      setPeers([{ id: socket.id || 'self', name: displayName || 'Host' }]);
    });

    socket.on('meet.join_request', (req: JoinRequest) => {
      setJoinRequests((prev) =>
        prev.some((r) => r.requestId === req.requestId) ? prev : [...prev, req]
      );
    });

    socket.on('meet.join_accepted', (data: { peers: PeerInfo[] }) => {
      setPeers(data.peers || []);
      setStage('in_call');
    });

    socket.on('meet.join_declined', () => {
      setStage('declined');
    });

    socket.on('meet.error', (data: { message: string }) => {
      setErrorMsg(data.message || 'Unable to join meeting');
      setStage('error');
    });

    socket.on('meet.blocked', () => {
      sessionStorage.removeItem('ff_meet_session');
      roomRef.current?.disconnect();
      setErrorMsg('You were removed from this meeting by the host.');
      setStage('error');
    });

    socket.on('meet.ended', () => {
      sessionStorage.removeItem('ff_meet_session');
      roomRef.current?.disconnect();
      setErrorMsg('The host ended the meeting for everyone.');
      setStage('error');
    });

    socket.on('meet.peer_joined', (data: { peerId: string; name: string }) => {
      setPeers((prev) =>
        prev.some((p) => p.id === data.peerId) ? prev : [...prev, { id: data.peerId, name: data.name }]
      );
    });

    socket.on('meet.peer_left', (data: { peerId: string }) => {
      setPeers((prev) => prev.filter((p) => p.id !== data.peerId));
    });

    socket.on('meet.hand_raise', (data: { peerId: string; raised: boolean; name: string }) => {
      if (data.peerId === socket.id) return;
      if (data.raised) {
        playChime(587);
      }
      setRaisedHands((prev) => ({ ...prev, [data.peerId]: !!data.raised }));
    });

    if (autoJoin || savedSession) {
      socket.on('connect', () => {
        if (savedSession?.isHost) {
          socket.emit('meet.create', { roomId, name: savedSession.name || 'Host' });
        } else {
          socket.emit('meet.request_join', { roomId, name: savedSession?.name || displayName || 'Member' });
        }
      });
    }

    return () => {
      socket.emit('meet.leave', { roomId });
      socket.disconnect();
    };
  }, [roomId]);

  // Connect to LiveKit SFU once admitted (stage === 'in_call')
  useEffect(() => {
    if (stage !== 'in_call') return;
    let cancelled = false;
    const room = new Room({ adaptiveStream: true, dynacast: true });
    roomRef.current = room;

    const syncLkPeers = () => {
      const list: LkRemotePeer[] = [];
      room.remoteParticipants.forEach((p: RemoteParticipant) => {
        let videoTrack: RemoteVideoTrack | null = null;
        let audioTrack: RemoteAudioTrack | null = null;
        let isScreenShare = false;
        p.trackPublications.forEach((pub) => {
          if (pub.track && pub.isSubscribed) {
            if (pub.source === Track.Source.ScreenShare && pub.track.kind === Track.Kind.Video) {
              videoTrack = pub.track as RemoteVideoTrack;
              isScreenShare = true;
            } else if (pub.track.kind === Track.Kind.Video && !isScreenShare) {
              videoTrack = pub.track as RemoteVideoTrack;
            } else if (pub.track.kind === Track.Kind.Audio) {
              audioTrack = pub.track as RemoteAudioTrack;
            }
          }
        });
        list.push({
          identity: p.identity,
          name: p.name || 'Guest',
          videoTrack,
          audioTrack,
          isScreenShare,
        });
      });
      setLkPeers(list);
    };

    room.on(RoomEvent.ParticipantConnected, syncLkPeers);
    room.on(RoomEvent.ParticipantDisconnected, syncLkPeers);
    room.on(RoomEvent.TrackSubscribed, syncLkPeers);
    room.on(RoomEvent.TrackUnsubscribed, syncLkPeers);
    room.on(RoomEvent.TrackPublished, syncLkPeers);
    room.on(RoomEvent.TrackUnpublished, syncLkPeers);
    room.on(RoomEvent.ActiveSpeakersChanged, (speakers) => {
      const map: Record<string, boolean> = {};
      speakers.forEach((p) => {
        map[p.identity] = true;
      });
      setActiveSpeakers(map);
    });
    room.on(RoomEvent.DataReceived, (payload, participant) => {
      try {
        const msg = JSON.parse(new TextDecoder().decode(payload));
        if (msg.type === 'reaction' && msg.emoji) {
          playChime(780);
          const id = Date.now() + Math.random();
          setFloatingReactions((prev) => [
            ...prev,
            { id, emoji: msg.emoji, name: msg.name || participant?.name || 'Guest' },
          ]);
          setTimeout(() => {
            setFloatingReactions((prev) => prev.filter((r) => r.id !== id));
          }, 2600);
        } else if (msg.type === 'hand') {
          const key = participant?.identity || msg.name || '';
          if (msg.raised) {
            playChime(587);
          }
          if (key) {
            setRaisedHands((prev) => ({ ...prev, [key]: !!msg.raised }));
          }
        } else if (msg.type === 'chat' && msg.text) {
          playChime(659.25);
          setChatMessages((prev) => [
            ...prev,
            {
              id: `${Date.now()}-${Math.random()}`,
              sender: msg.name || participant?.name || 'Guest',
              text: msg.text,
              time: msg.time || new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
            },
          ]);
          setUnreadChat((c) => c + 1);
        } else if (msg.type === 'mute') {
          const myId = room.localParticipant.identity;
          if ((msg.targetId === 'all' || msg.targetId === myId) && !isHost && !savedSession?.isHost) {
            room.localParticipant.setMicrophoneEnabled(false).catch(() => {});
            setMicOn(false);
          }
        } else if (msg.type === 'caption' && msg.text) {
          const sender = msg.name || participant?.name || 'Guest';
          fetch(`${API_BASE}/meet/translate`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ text: msg.text, targetLang }),
          })
            .then((r) => r.json())
            .then((d) => {
              setCaptionLine({ sender, text: d?.translated || msg.text });
            })
            .catch(() => {
              setCaptionLine({ sender, text: msg.text });
            });
        }
      } catch {
        // ignore malformed data
      }
    });
    room.on(RoomEvent.LocalTrackPublished, () => {
      const camPub = room.localParticipant.getTrackPublication(Track.Source.Camera);
      if (camPub?.track && localVideoRef.current) {
        (camPub.track as LocalVideoTrack).attach(localVideoRef.current);
      }
      const scrPub = room.localParticipant.getTrackPublication(Track.Source.ScreenShare);
      if (scrPub?.track && screenVideoRef.current) {
        (scrPub.track as LocalVideoTrack).attach(screenVideoRef.current);
      }
    });

    (async () => {
      try {
        const res = await fetch(`${API_BASE}/meet/${roomId}/token`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            name: displayName || 'Guest',
            identity: socketRef.current?.id || `u-${Math.random().toString(36).slice(2, 8)}`,
          }),
        });
        const { token, url } = await res.json();
        if (cancelled || !token || !url) return;
        await room.connect(url, token);
        if (cancelled) {
          room.disconnect();
          return;
        }
        syncLkPeers();
        if (micOn) await room.localParticipant.setMicrophoneEnabled(true).catch(() => setMicOn(false));
        if (camOn) await room.localParticipant.setCameraEnabled(true).catch(() => setCamOn(false));
      } catch (err) {
        console.error('LiveKit meet error:', err);
      }
    })();

    return () => {
      cancelled = true;
      room.disconnect();
      roomRef.current = null;
    };
  }, [stage, roomId]);

  // Attach local camera/screen preview
  useEffect(() => {
    const room = roomRef.current;
    if (!room || stage !== 'in_call') return;
    if (screenOn && screenVideoRef.current) {
      const pub = room.localParticipant.getTrackPublication(Track.Source.ScreenShare);
      const track = pub?.track as LocalVideoTrack | undefined;
      if (track) track.attach(screenVideoRef.current);
      return () => {
        if (track && screenVideoRef.current) track.detach(screenVideoRef.current);
      };
    }
    if (camOn && localVideoRef.current) {
      const pub = room.localParticipant.getTrackPublication(Track.Source.Camera);
      const track = pub?.track as LocalVideoTrack | undefined;
      if (track) track.attach(localVideoRef.current);
      return () => {
        if (track && localVideoRef.current) track.detach(localVideoRef.current);
      };
    }
  }, [stage, camOn, screenOn]);

  // Web Speech API live captions & translation
  useEffect(() => {
    if (!captionsOn || stage !== 'in_call') return;
    const SpeechRec = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRec) {
      setNotice('Live captions are not supported in this browser.');
      setTimeout(() => setNotice(null), 3500);
      setCaptionsOn(false);
      return;
    }
    const rec = new SpeechRec();
    rec.continuous = true;
    rec.interimResults = false;
    rec.onresult = (ev: any) => {
      const last = ev.results[ev.results.length - 1];
      const text = last?.[0]?.transcript?.trim();
      if (!text) return;
      fetch(`${API_BASE}/meet/translate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text, targetLang }),
      })
        .then((r) => r.json())
        .then((d) => setCaptionLine({ sender: `${displayName || 'You'} (You)`, text: d?.translated || text }))
        .catch(() => setCaptionLine({ sender: `${displayName || 'You'} (You)`, text }));
      if (roomRef.current) {
        const data = new TextEncoder().encode(
          JSON.stringify({ type: 'caption', text, name: displayName || 'Guest' })
        );
        roomRef.current.localParticipant.publishData(data, { reliable: true }).catch(() => {});
      }
    };
    rec.onerror = () => {};
    try {
      rec.start();
    } catch {
      // ignore
    }
    return () => {
      try {
        rec.stop();
      } catch {
        // ignore
      }
    };
  }, [captionsOn, stage, targetLang, displayName]);

  const handleStartOrAskToJoin = () => {
    const name = displayName.trim() || (isHost ? 'Host' : 'Guest');
    setDisplayName(name);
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

  const handleBlockUser = (targetId: string) => {
    socketRef.current?.emit('meet.block_user', { roomId, targetId });
  };

  const handleMuteParticipant = (targetId: string | 'all') => {
    if (!roomRef.current) return;
    const data = new TextEncoder().encode(JSON.stringify({ type: 'mute', targetId }));
    roomRef.current.localParticipant.publishData(data, { reliable: true }).catch(() => {});
  };

  const toggleMic = async () => {
    const next = !micOn;
    setMicOn(next);
    if (roomRef.current) {
      await roomRef.current.localParticipant.setMicrophoneEnabled(next).catch(() => setMicOn(!next));
    }
  };

  const toggleCam = async () => {
    const next = !camOn;
    setCamOn(next);
    if (roomRef.current) {
      await roomRef.current.localParticipant.setCameraEnabled(next).catch(() => setCamOn(!next));
    }
  };

  const toggleScreenShare = async () => {
    if (!navigator.mediaDevices?.getDisplayMedia) {
      setNotice('Screen sharing is not supported on this mobile browser.');
      setTimeout(() => setNotice(null), 3500);
      return;
    }
    const next = !screenOn;
    setScreenOn(next);
    if (roomRef.current) {
      await roomRef.current.localParticipant.setScreenShareEnabled(next).catch(() => setScreenOn(!next));
    }
  };

  const copyLink = () => {
    navigator.clipboard?.writeText(meetLink);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const sendReaction = (emoji: string) => {
    playChime(780);
    const id = Date.now() + Math.random();
    setFloatingReactions((prev) => [...prev, { id, emoji, name: displayName || 'You' }]);
    setTimeout(() => {
      setFloatingReactions((prev) => prev.filter((r) => r.id !== id));
    }, 2600);
    setShowReactions(false);
    if (roomRef.current) {
      const data = new TextEncoder().encode(
        JSON.stringify({ type: 'reaction', emoji, name: displayName || 'Guest' })
      );
      roomRef.current.localParticipant.publishData(data, { reliable: true }).catch(() => {});
    }
  };

  const toggleHandRaise = () => {
    const next = !handRaised;
    setHandRaised(next);
    if (next) playChime(587);
    socketRef.current?.emit('meet.hand_raise', {
      roomId,
      raised: next,
      name: displayName || 'Guest',
    });
    if (roomRef.current) {
      const data = new TextEncoder().encode(
        JSON.stringify({ type: 'hand', raised: next, name: displayName || 'Guest' })
      );
      roomRef.current.localParticipant.publishData(data, { reliable: true }).catch(() => {});
    }
  };

  const sendChatMessage = (e: React.FormEvent) => {
    e.preventDefault();
    const text = chatInput.trim();
    if (!text) return;
    const time = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    setChatMessages((prev) => [
      ...prev,
      { id: `${Date.now()}-${Math.random()}`, sender: `${displayName || 'You'} (You)`, text, time },
    ]);
    setChatInput('');
    if (roomRef.current) {
      const data = new TextEncoder().encode(
        JSON.stringify({ type: 'chat', text, name: displayName || 'Guest', time })
      );
      roomRef.current.localParticipant.publishData(data, { reliable: true }).catch(() => {});
    }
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
            {/* Host Leave vs End Meeting for Everyone Modal */}
      {showLeaveModal && (
        <div className="fixed inset-0 z-[110] bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-[#292a2d] border border-slate-700 rounded-2xl p-5 max-w-sm w-full text-white shadow-2xl">
            <h3 className="text-base font-semibold mb-1.5">Leave or end the call?</h3>
            <p className="text-xs text-slate-300 mb-5">
              You can just leave the call or end the meeting for all participants.
            </p>
            <div className="flex flex-col gap-2">
              <button
                onClick={() => {
                  setShowLeaveModal(false);
                  sessionStorage.removeItem('ff_meet_session');
                  socketRef.current?.emit('meet.leave', { roomId });
                  onExit();
                }}
                className="w-full py-2.5 rounded-xl bg-[#3c4043] hover:bg-[#4a4e52] text-xs font-semibold cursor-pointer"
              >
                Just leave the call
              </button>
              <button
                onClick={() => {
                  setShowLeaveModal(false);
                  sessionStorage.removeItem('ff_meet_session');
                  socketRef.current?.emit('meet.end_all', { roomId });
                  onExit();
                }}
                className="w-full py-2.5 rounded-xl bg-[#ea4335] hover:bg-[#d93025] text-xs font-semibold cursor-pointer"
              >
                End meeting for everyone
              </button>
              <button
                onClick={() => setShowLeaveModal(false)}
                className="w-full py-2 rounded-xl text-xs text-slate-400 hover:text-white cursor-pointer"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}
    </div>

          <button
            onClick={handleStartOrAskToJoin}
            className="w-full py-3 bg-emerald-600 hover:bg-emerald-500 text-white font-semibold rounded-xl transition-colors cursor-pointer"
          >
            {isHost ? 'Start Meeting Now' : 'Ask to Join'}
          </button>
          {/* Host Leave vs End Meeting for Everyone Modal */}
      {showLeaveModal && (
        <div className="fixed inset-0 z-[110] bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-[#292a2d] border border-slate-700 rounded-2xl p-5 max-w-sm w-full text-white shadow-2xl">
            <h3 className="text-base font-semibold mb-1.5">Leave or end the call?</h3>
            <p className="text-xs text-slate-300 mb-5">
              You can just leave the call or end the meeting for all participants.
            </p>
            <div className="flex flex-col gap-2">
              <button
                onClick={() => {
                  setShowLeaveModal(false);
                  sessionStorage.removeItem('ff_meet_session');
                  socketRef.current?.emit('meet.leave', { roomId });
                  onExit();
                }}
                className="w-full py-2.5 rounded-xl bg-[#3c4043] hover:bg-[#4a4e52] text-xs font-semibold cursor-pointer"
              >
                Just leave the call
              </button>
              <button
                onClick={() => {
                  setShowLeaveModal(false);
                  sessionStorage.removeItem('ff_meet_session');
                  socketRef.current?.emit('meet.end_all', { roomId });
                  onExit();
                }}
                className="w-full py-2.5 rounded-xl bg-[#ea4335] hover:bg-[#d93025] text-xs font-semibold cursor-pointer"
              >
                End meeting for everyone
              </button>
              <button
                onClick={() => setShowLeaveModal(false)}
                className="w-full py-2 rounded-xl text-xs text-slate-400 hover:text-white cursor-pointer"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
        {/* Host Leave vs End Meeting for Everyone Modal */}
      {showLeaveModal && (
        <div className="fixed inset-0 z-[110] bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-[#292a2d] border border-slate-700 rounded-2xl p-5 max-w-sm w-full text-white shadow-2xl">
            <h3 className="text-base font-semibold mb-1.5">Leave or end the call?</h3>
            <p className="text-xs text-slate-300 mb-5">
              You can just leave the call or end the meeting for all participants.
            </p>
            <div className="flex flex-col gap-2">
              <button
                onClick={() => {
                  setShowLeaveModal(false);
                  sessionStorage.removeItem('ff_meet_session');
                  socketRef.current?.emit('meet.leave', { roomId });
                  onExit();
                }}
                className="w-full py-2.5 rounded-xl bg-[#3c4043] hover:bg-[#4a4e52] text-xs font-semibold cursor-pointer"
              >
                Just leave the call
              </button>
              <button
                onClick={() => {
                  setShowLeaveModal(false);
                  sessionStorage.removeItem('ff_meet_session');
                  socketRef.current?.emit('meet.end_all', { roomId });
                  onExit();
                }}
                className="w-full py-2.5 rounded-xl bg-[#ea4335] hover:bg-[#d93025] text-xs font-semibold cursor-pointer"
              >
                End meeting for everyone
              </button>
              <button
                onClick={() => setShowLeaveModal(false)}
                className="w-full py-2 rounded-xl text-xs text-slate-400 hover:text-white cursor-pointer"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}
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
        {/* Host Leave vs End Meeting for Everyone Modal */}
      {showLeaveModal && (
        <div className="fixed inset-0 z-[110] bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-[#292a2d] border border-slate-700 rounded-2xl p-5 max-w-sm w-full text-white shadow-2xl">
            <h3 className="text-base font-semibold mb-1.5">Leave or end the call?</h3>
            <p className="text-xs text-slate-300 mb-5">
              You can just leave the call or end the meeting for all participants.
            </p>
            <div className="flex flex-col gap-2">
              <button
                onClick={() => {
                  setShowLeaveModal(false);
                  sessionStorage.removeItem('ff_meet_session');
                  socketRef.current?.emit('meet.leave', { roomId });
                  onExit();
                }}
                className="w-full py-2.5 rounded-xl bg-[#3c4043] hover:bg-[#4a4e52] text-xs font-semibold cursor-pointer"
              >
                Just leave the call
              </button>
              <button
                onClick={() => {
                  setShowLeaveModal(false);
                  sessionStorage.removeItem('ff_meet_session');
                  socketRef.current?.emit('meet.end_all', { roomId });
                  onExit();
                }}
                className="w-full py-2.5 rounded-xl bg-[#ea4335] hover:bg-[#d93025] text-xs font-semibold cursor-pointer"
              >
                End meeting for everyone
              </button>
              <button
                onClick={() => setShowLeaveModal(false)}
                className="w-full py-2 rounded-xl text-xs text-slate-400 hover:text-white cursor-pointer"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
    );
  }

  if (stage === 'declined' || stage === 'error') {
    return (
      <div className="min-h-screen bg-[#0F172A] text-white flex flex-col items-center justify-center p-4 text-center">
        <div className="w-14 h-14 rounded-2xl bg-rose-500/15 text-rose-400 flex items-center justify-center mb-4">
          <UserX className="w-7 h-7" />
          {/* Host Leave vs End Meeting for Everyone Modal */}
      {showLeaveModal && (
        <div className="fixed inset-0 z-[110] bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-[#292a2d] border border-slate-700 rounded-2xl p-5 max-w-sm w-full text-white shadow-2xl">
            <h3 className="text-base font-semibold mb-1.5">Leave or end the call?</h3>
            <p className="text-xs text-slate-300 mb-5">
              You can just leave the call or end the meeting for all participants.
            </p>
            <div className="flex flex-col gap-2">
              <button
                onClick={() => {
                  setShowLeaveModal(false);
                  sessionStorage.removeItem('ff_meet_session');
                  socketRef.current?.emit('meet.leave', { roomId });
                  onExit();
                }}
                className="w-full py-2.5 rounded-xl bg-[#3c4043] hover:bg-[#4a4e52] text-xs font-semibold cursor-pointer"
              >
                Just leave the call
              </button>
              <button
                onClick={() => {
                  setShowLeaveModal(false);
                  sessionStorage.removeItem('ff_meet_session');
                  socketRef.current?.emit('meet.end_all', { roomId });
                  onExit();
                }}
                className="w-full py-2.5 rounded-xl bg-[#ea4335] hover:bg-[#d93025] text-xs font-semibold cursor-pointer"
              >
                End meeting for everyone
              </button>
              <button
                onClick={() => setShowLeaveModal(false)}
                className="w-full py-2 rounded-xl text-xs text-slate-400 hover:text-white cursor-pointer"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}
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
        {/* Host Leave vs End Meeting for Everyone Modal */}
      {showLeaveModal && (
        <div className="fixed inset-0 z-[110] bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-[#292a2d] border border-slate-700 rounded-2xl p-5 max-w-sm w-full text-white shadow-2xl">
            <h3 className="text-base font-semibold mb-1.5">Leave or end the call?</h3>
            <p className="text-xs text-slate-300 mb-5">
              You can just leave the call or end the meeting for all participants.
            </p>
            <div className="flex flex-col gap-2">
              <button
                onClick={() => {
                  setShowLeaveModal(false);
                  sessionStorage.removeItem('ff_meet_session');
                  socketRef.current?.emit('meet.leave', { roomId });
                  onExit();
                }}
                className="w-full py-2.5 rounded-xl bg-[#3c4043] hover:bg-[#4a4e52] text-xs font-semibold cursor-pointer"
              >
                Just leave the call
              </button>
              <button
                onClick={() => {
                  setShowLeaveModal(false);
                  sessionStorage.removeItem('ff_meet_session');
                  socketRef.current?.emit('meet.end_all', { roomId });
                  onExit();
                }}
                className="w-full py-2.5 rounded-xl bg-[#ea4335] hover:bg-[#d93025] text-xs font-semibold cursor-pointer"
              >
                End meeting for everyone
              </button>
              <button
                onClick={() => setShowLeaveModal(false)}
                className="w-full py-2 rounded-xl text-xs text-slate-400 hover:text-white cursor-pointer"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
    );
  }

  const remoteList =
    lkPeers.length > 0
      ? lkPeers
      : peers
          .filter((p) => p.id !== socketRef.current?.id)
          .map((p) => ({
            identity: p.id,
            name: p.name,
            videoTrack: null,
            audioTrack: null,
            isScreenShare: false,
          }));
  const activePresenter = screenOn
    ? { type: 'local' as const }
    : remoteList.find((p) => p.isScreenShare)
    ? { type: 'remote' as const, peer: remoteList.find((p) => p.isScreenShare)! }
    : pinnedId === 'local'
    ? { type: 'local' as const }
    : pinnedId && remoteList.find((p) => p.identity === pinnedId)
    ? { type: 'remote' as const, peer: remoteList.find((p) => p.identity === pinnedId)! }
    : null;
  const hasPresenter = !!activePresenter;
  const participantCount = Math.max(peers.length, 1 + lkPeers.length);
  const raisedCount = (handRaised ? 1 : 0) + Object.values(raisedHands).filter(Boolean).length;

  return (
    <div className="fixed inset-0 h-[100dvh] w-screen bg-[#202124] text-white flex flex-col overflow-hidden">
      {/* Top Bar */}
      <header className="h-14 px-3 sm:px-5 flex items-center justify-between flex-shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse flex-shrink-0" />
          <span className="font-medium text-sm sm:text-base truncate">FlutterFlirt Meet</span>
          <button
            onClick={() => {
              setPeopleOpen((v) => !v);
              setChatOpen(false);
            }}
            className={`text-xs px-2.5 py-0.5 rounded-full flex items-center gap-1 flex-shrink-0 cursor-pointer transition-colors ${
              peopleOpen ? 'bg-[#8ab4f8] text-[#202124] font-semibold' : 'text-slate-300 bg-[#3c4043] hover:bg-[#4a4e52]'
            }`}
            title="Show everyone"
          >
            <Users className="w-3 h-3" /> {participantCount}
          </button>
          {raisedCount > 0 && (
            <button
              onClick={() => {
                setPeopleOpen(true);
                setChatOpen(false);
              }}
              className="text-xs px-2.5 py-0.5 rounded-full bg-amber-500 text-slate-950 font-semibold flex items-center gap-1 flex-shrink-0 cursor-pointer shadow"
              title="Raised hands"
            >
              <Hand className="w-3 h-3" /> {raisedCount}
            </button>
          )}
          {/* Host Leave vs End Meeting for Everyone Modal */}
      {showLeaveModal && (
        <div className="fixed inset-0 z-[110] bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-[#292a2d] border border-slate-700 rounded-2xl p-5 max-w-sm w-full text-white shadow-2xl">
            <h3 className="text-base font-semibold mb-1.5">Leave or end the call?</h3>
            <p className="text-xs text-slate-300 mb-5">
              You can just leave the call or end the meeting for all participants.
            </p>
            <div className="flex flex-col gap-2">
              <button
                onClick={() => {
                  setShowLeaveModal(false);
                  sessionStorage.removeItem('ff_meet_session');
                  socketRef.current?.emit('meet.leave', { roomId });
                  onExit();
                }}
                className="w-full py-2.5 rounded-xl bg-[#3c4043] hover:bg-[#4a4e52] text-xs font-semibold cursor-pointer"
              >
                Just leave the call
              </button>
              <button
                onClick={() => {
                  setShowLeaveModal(false);
                  sessionStorage.removeItem('ff_meet_session');
                  socketRef.current?.emit('meet.end_all', { roomId });
                  onExit();
                }}
                className="w-full py-2.5 rounded-xl bg-[#ea4335] hover:bg-[#d93025] text-xs font-semibold cursor-pointer"
              >
                End meeting for everyone
              </button>
              <button
                onClick={() => setShowLeaveModal(false)}
                className="w-full py-2 rounded-xl text-xs text-slate-400 hover:text-white cursor-pointer"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
        <button
          onClick={copyLink}
          className="flex items-center gap-1.5 px-3 py-1.5 bg-[#3c4043] hover:bg-[#4a4e52] rounded-full text-xs font-medium cursor-pointer transition-colors flex-shrink-0"
        >
          {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
          <span>{copied ? 'Copied' : 'Copy link'}</span>
        </button>
      </header>

      {notice && (
        <div className="mx-4 mt-2 px-3 py-2 bg-amber-500/20 border border-amber-500/40 text-amber-200 text-xs rounded-xl text-center">
          {notice}
          {/* Host Leave vs End Meeting for Everyone Modal */}
      {showLeaveModal && (
        <div className="fixed inset-0 z-[110] bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-[#292a2d] border border-slate-700 rounded-2xl p-5 max-w-sm w-full text-white shadow-2xl">
            <h3 className="text-base font-semibold mb-1.5">Leave or end the call?</h3>
            <p className="text-xs text-slate-300 mb-5">
              You can just leave the call or end the meeting for all participants.
            </p>
            <div className="flex flex-col gap-2">
              <button
                onClick={() => {
                  setShowLeaveModal(false);
                  sessionStorage.removeItem('ff_meet_session');
                  socketRef.current?.emit('meet.leave', { roomId });
                  onExit();
                }}
                className="w-full py-2.5 rounded-xl bg-[#3c4043] hover:bg-[#4a4e52] text-xs font-semibold cursor-pointer"
              >
                Just leave the call
              </button>
              <button
                onClick={() => {
                  setShowLeaveModal(false);
                  sessionStorage.removeItem('ff_meet_session');
                  socketRef.current?.emit('meet.end_all', { roomId });
                  onExit();
                }}
                className="w-full py-2.5 rounded-xl bg-[#ea4335] hover:bg-[#d93025] text-xs font-semibold cursor-pointer"
              >
                End meeting for everyone
              </button>
              <button
                onClick={() => setShowLeaveModal(false)}
                className="w-full py-2 rounded-xl text-xs text-slate-400 hover:text-white cursor-pointer"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
      )}

      {/* Floating Reactions */}
      {floatingReactions.length > 0 && (
        <div className="fixed bottom-24 left-6 z-[95] flex flex-col gap-1.5 pointer-events-none">
          {floatingReactions.map((r) => (
            <div
              key={r.id}
              className="px-3 py-1.5 bg-slate-900/90 border border-slate-700 rounded-full text-sm flex items-center gap-2 shadow-xl animate-bounce"
            >
              <span className="text-xl">{r.emoji}</span>
              <span className="text-xs text-slate-200 font-medium">{r.name}</span>
              {/* Host Leave vs End Meeting for Everyone Modal */}
      {showLeaveModal && (
        <div className="fixed inset-0 z-[110] bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-[#292a2d] border border-slate-700 rounded-2xl p-5 max-w-sm w-full text-white shadow-2xl">
            <h3 className="text-base font-semibold mb-1.5">Leave or end the call?</h3>
            <p className="text-xs text-slate-300 mb-5">
              You can just leave the call or end the meeting for all participants.
            </p>
            <div className="flex flex-col gap-2">
              <button
                onClick={() => {
                  setShowLeaveModal(false);
                  sessionStorage.removeItem('ff_meet_session');
                  socketRef.current?.emit('meet.leave', { roomId });
                  onExit();
                }}
                className="w-full py-2.5 rounded-xl bg-[#3c4043] hover:bg-[#4a4e52] text-xs font-semibold cursor-pointer"
              >
                Just leave the call
              </button>
              <button
                onClick={() => {
                  setShowLeaveModal(false);
                  sessionStorage.removeItem('ff_meet_session');
                  socketRef.current?.emit('meet.end_all', { roomId });
                  onExit();
                }}
                className="w-full py-2.5 rounded-xl bg-[#ea4335] hover:bg-[#d93025] text-xs font-semibold cursor-pointer"
              >
                End meeting for everyone
              </button>
              <button
                onClick={() => setShowLeaveModal(false)}
                className="w-full py-2 rounded-xl text-xs text-slate-400 hover:text-white cursor-pointer"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
          ))}
          {/* Host Leave vs End Meeting for Everyone Modal */}
      {showLeaveModal && (
        <div className="fixed inset-0 z-[110] bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-[#292a2d] border border-slate-700 rounded-2xl p-5 max-w-sm w-full text-white shadow-2xl">
            <h3 className="text-base font-semibold mb-1.5">Leave or end the call?</h3>
            <p className="text-xs text-slate-300 mb-5">
              You can just leave the call or end the meeting for all participants.
            </p>
            <div className="flex flex-col gap-2">
              <button
                onClick={() => {
                  setShowLeaveModal(false);
                  sessionStorage.removeItem('ff_meet_session');
                  socketRef.current?.emit('meet.leave', { roomId });
                  onExit();
                }}
                className="w-full py-2.5 rounded-xl bg-[#3c4043] hover:bg-[#4a4e52] text-xs font-semibold cursor-pointer"
              >
                Just leave the call
              </button>
              <button
                onClick={() => {
                  setShowLeaveModal(false);
                  sessionStorage.removeItem('ff_meet_session');
                  socketRef.current?.emit('meet.end_all', { roomId });
                  onExit();
                }}
                className="w-full py-2.5 rounded-xl bg-[#ea4335] hover:bg-[#d93025] text-xs font-semibold cursor-pointer"
              >
                End meeting for everyone
              </button>
              <button
                onClick={() => setShowLeaveModal(false)}
                className="w-full py-2 rounded-xl text-xs text-slate-400 hover:text-white cursor-pointer"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}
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
                {/* Host Leave vs End Meeting for Everyone Modal */}
      {showLeaveModal && (
        <div className="fixed inset-0 z-[110] bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-[#292a2d] border border-slate-700 rounded-2xl p-5 max-w-sm w-full text-white shadow-2xl">
            <h3 className="text-base font-semibold mb-1.5">Leave or end the call?</h3>
            <p className="text-xs text-slate-300 mb-5">
              You can just leave the call or end the meeting for all participants.
            </p>
            <div className="flex flex-col gap-2">
              <button
                onClick={() => {
                  setShowLeaveModal(false);
                  sessionStorage.removeItem('ff_meet_session');
                  socketRef.current?.emit('meet.leave', { roomId });
                  onExit();
                }}
                className="w-full py-2.5 rounded-xl bg-[#3c4043] hover:bg-[#4a4e52] text-xs font-semibold cursor-pointer"
              >
                Just leave the call
              </button>
              <button
                onClick={() => {
                  setShowLeaveModal(false);
                  sessionStorage.removeItem('ff_meet_session');
                  socketRef.current?.emit('meet.end_all', { roomId });
                  onExit();
                }}
                className="w-full py-2.5 rounded-xl bg-[#ea4335] hover:bg-[#d93025] text-xs font-semibold cursor-pointer"
              >
                End meeting for everyone
              </button>
              <button
                onClick={() => setShowLeaveModal(false)}
                className="w-full py-2 rounded-xl text-xs text-slate-400 hover:text-white cursor-pointer"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
              {/* Host Leave vs End Meeting for Everyone Modal */}
      {showLeaveModal && (
        <div className="fixed inset-0 z-[110] bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-[#292a2d] border border-slate-700 rounded-2xl p-5 max-w-sm w-full text-white shadow-2xl">
            <h3 className="text-base font-semibold mb-1.5">Leave or end the call?</h3>
            <p className="text-xs text-slate-300 mb-5">
              You can just leave the call or end the meeting for all participants.
            </p>
            <div className="flex flex-col gap-2">
              <button
                onClick={() => {
                  setShowLeaveModal(false);
                  sessionStorage.removeItem('ff_meet_session');
                  socketRef.current?.emit('meet.leave', { roomId });
                  onExit();
                }}
                className="w-full py-2.5 rounded-xl bg-[#3c4043] hover:bg-[#4a4e52] text-xs font-semibold cursor-pointer"
              >
                Just leave the call
              </button>
              <button
                onClick={() => {
                  setShowLeaveModal(false);
                  sessionStorage.removeItem('ff_meet_session');
                  socketRef.current?.emit('meet.end_all', { roomId });
                  onExit();
                }}
                className="w-full py-2.5 rounded-xl bg-[#ea4335] hover:bg-[#d93025] text-xs font-semibold cursor-pointer"
              >
                End meeting for everyone
              </button>
              <button
                onClick={() => setShowLeaveModal(false)}
                className="w-full py-2 rounded-xl text-xs text-slate-400 hover:text-white cursor-pointer"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
          ))}
          {/* Host Leave vs End Meeting for Everyone Modal */}
      {showLeaveModal && (
        <div className="fixed inset-0 z-[110] bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-[#292a2d] border border-slate-700 rounded-2xl p-5 max-w-sm w-full text-white shadow-2xl">
            <h3 className="text-base font-semibold mb-1.5">Leave or end the call?</h3>
            <p className="text-xs text-slate-300 mb-5">
              You can just leave the call or end the meeting for all participants.
            </p>
            <div className="flex flex-col gap-2">
              <button
                onClick={() => {
                  setShowLeaveModal(false);
                  sessionStorage.removeItem('ff_meet_session');
                  socketRef.current?.emit('meet.leave', { roomId });
                  onExit();
                }}
                className="w-full py-2.5 rounded-xl bg-[#3c4043] hover:bg-[#4a4e52] text-xs font-semibold cursor-pointer"
              >
                Just leave the call
              </button>
              <button
                onClick={() => {
                  setShowLeaveModal(false);
                  sessionStorage.removeItem('ff_meet_session');
                  socketRef.current?.emit('meet.end_all', { roomId });
                  onExit();
                }}
                className="w-full py-2.5 rounded-xl bg-[#ea4335] hover:bg-[#d93025] text-xs font-semibold cursor-pointer"
              >
                End meeting for everyone
              </button>
              <button
                onClick={() => setShowLeaveModal(false)}
                className="w-full py-2 rounded-xl text-xs text-slate-400 hover:text-white cursor-pointer"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
      )}

      {/* Video Grid / Google Meet Stage + Filmstrip */}
      {hasPresenter && activePresenter ? (
        <main className="flex-1 p-4 flex flex-col lg:flex-row gap-4 min-h-0 overflow-hidden">
          {/* Main Single Presentation / Pinned Stage */}
          <div className="flex-1 min-h-[240px] relative bg-[#292a2d] border border-slate-700/80 rounded-2xl flex items-center justify-center overflow-hidden">
            {activePresenter.type === 'local' ? (
              screenOn ? (
                <video ref={screenVideoRef} autoPlay muted playsInline className="w-full h-full object-contain bg-black" />
              ) : camOn ? (
                <video ref={localVideoRef} autoPlay muted playsInline className="w-full h-full object-cover" />
              ) : (
                <div className="w-24 h-24 rounded-full bg-indigo-600 flex items-center justify-center text-3xl font-bold">
                  {(displayName || 'Y')[0].toUpperCase()}
                  {/* Host Leave vs End Meeting for Everyone Modal */}
      {showLeaveModal && (
        <div className="fixed inset-0 z-[110] bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-[#292a2d] border border-slate-700 rounded-2xl p-5 max-w-sm w-full text-white shadow-2xl">
            <h3 className="text-base font-semibold mb-1.5">Leave or end the call?</h3>
            <p className="text-xs text-slate-300 mb-5">
              You can just leave the call or end the meeting for all participants.
            </p>
            <div className="flex flex-col gap-2">
              <button
                onClick={() => {
                  setShowLeaveModal(false);
                  sessionStorage.removeItem('ff_meet_session');
                  socketRef.current?.emit('meet.leave', { roomId });
                  onExit();
                }}
                className="w-full py-2.5 rounded-xl bg-[#3c4043] hover:bg-[#4a4e52] text-xs font-semibold cursor-pointer"
              >
                Just leave the call
              </button>
              <button
                onClick={() => {
                  setShowLeaveModal(false);
                  sessionStorage.removeItem('ff_meet_session');
                  socketRef.current?.emit('meet.end_all', { roomId });
                  onExit();
                }}
                className="w-full py-2.5 rounded-xl bg-[#ea4335] hover:bg-[#d93025] text-xs font-semibold cursor-pointer"
              >
                End meeting for everyone
              </button>
              <button
                onClick={() => setShowLeaveModal(false)}
                className="w-full py-2 rounded-xl text-xs text-slate-400 hover:text-white cursor-pointer"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
              )
            ) : (
              <>
                {activePresenter.peer.audioTrack && (
                  <audio
                    autoPlay
                    playsInline
                    ref={(el) => {
                      if (el && activePresenter.peer.audioTrack) activePresenter.peer.audioTrack.attach(el);
                    }}
                  />
                )}
                {activePresenter.peer.videoTrack ? (
                  <video
                    autoPlay
                    playsInline
                    muted
                    ref={(el) => {
                      if (el && activePresenter.peer.videoTrack) activePresenter.peer.videoTrack.attach(el);
                    }}
                    className={`w-full h-full ${activePresenter.peer.isScreenShare ? 'object-contain bg-black' : 'object-cover'}`}
                  />
                ) : (
                  <div className="w-24 h-24 rounded-full bg-emerald-600 flex items-center justify-center text-3xl font-bold">
                    {(activePresenter.peer.name || 'G')[0].toUpperCase()}
                    {/* Host Leave vs End Meeting for Everyone Modal */}
      {showLeaveModal && (
        <div className="fixed inset-0 z-[110] bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-[#292a2d] border border-slate-700 rounded-2xl p-5 max-w-sm w-full text-white shadow-2xl">
            <h3 className="text-base font-semibold mb-1.5">Leave or end the call?</h3>
            <p className="text-xs text-slate-300 mb-5">
              You can just leave the call or end the meeting for all participants.
            </p>
            <div className="flex flex-col gap-2">
              <button
                onClick={() => {
                  setShowLeaveModal(false);
                  sessionStorage.removeItem('ff_meet_session');
                  socketRef.current?.emit('meet.leave', { roomId });
                  onExit();
                }}
                className="w-full py-2.5 rounded-xl bg-[#3c4043] hover:bg-[#4a4e52] text-xs font-semibold cursor-pointer"
              >
                Just leave the call
              </button>
              <button
                onClick={() => {
                  setShowLeaveModal(false);
                  sessionStorage.removeItem('ff_meet_session');
                  socketRef.current?.emit('meet.end_all', { roomId });
                  onExit();
                }}
                className="w-full py-2.5 rounded-xl bg-[#ea4335] hover:bg-[#d93025] text-xs font-semibold cursor-pointer"
              >
                End meeting for everyone
              </button>
              <button
                onClick={() => setShowLeaveModal(false)}
                className="w-full py-2 rounded-xl text-xs text-slate-400 hover:text-white cursor-pointer"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
                )}
              </>
            )}
            <span className="absolute bottom-3 left-3 px-2.5 py-1 bg-black/70 rounded-lg text-xs font-medium">
              {activePresenter.type === 'local'
                ? screenOn
                  ? `${displayName} (You) are presenting`
                  : `${displayName} (You)`
                : activePresenter.peer.isScreenShare
                ? `${activePresenter.peer.name} is presenting`
                : activePresenter.peer.name}
            </span>
            {pinnedId && (
              <button
                onClick={() => setPinnedId(null)}
                title="Unpin"
                className="absolute top-3 right-3 p-2 rounded-full bg-black/60 hover:bg-[#8ab4f8] hover:text-[#202124] text-white cursor-pointer transition-colors"
              >
                <PinOff className="w-4 h-4" />
              </button>
            )}
            {/* Host Leave vs End Meeting for Everyone Modal */}
      {showLeaveModal && (
        <div className="fixed inset-0 z-[110] bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-[#292a2d] border border-slate-700 rounded-2xl p-5 max-w-sm w-full text-white shadow-2xl">
            <h3 className="text-base font-semibold mb-1.5">Leave or end the call?</h3>
            <p className="text-xs text-slate-300 mb-5">
              You can just leave the call or end the meeting for all participants.
            </p>
            <div className="flex flex-col gap-2">
              <button
                onClick={() => {
                  setShowLeaveModal(false);
                  sessionStorage.removeItem('ff_meet_session');
                  socketRef.current?.emit('meet.leave', { roomId });
                  onExit();
                }}
                className="w-full py-2.5 rounded-xl bg-[#3c4043] hover:bg-[#4a4e52] text-xs font-semibold cursor-pointer"
              >
                Just leave the call
              </button>
              <button
                onClick={() => {
                  setShowLeaveModal(false);
                  sessionStorage.removeItem('ff_meet_session');
                  socketRef.current?.emit('meet.end_all', { roomId });
                  onExit();
                }}
                className="w-full py-2.5 rounded-xl bg-[#ea4335] hover:bg-[#d93025] text-xs font-semibold cursor-pointer"
              >
                End meeting for everyone
              </button>
              <button
                onClick={() => setShowLeaveModal(false)}
                className="w-full py-2 rounded-xl text-xs text-slate-400 hover:text-white cursor-pointer"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}
    </div>

          {/* Right Filmstrip */}
          <div className="lg:w-64 flex lg:flex-col gap-3 overflow-x-auto lg:overflow-y-auto flex-shrink-0">
            {activePresenter.type !== 'local' && (
              <div className="w-44 lg:w-full aspect-video relative bg-[#1E293B] border border-slate-700/80 rounded-2xl flex flex-col items-center justify-center overflow-hidden flex-shrink-0">
                {camOn ? (
                  <video ref={localVideoRef} autoPlay muted playsInline className="w-full h-full object-cover" />
                ) : (
                  <div className="w-12 h-12 rounded-xl bg-indigo-600 flex items-center justify-center text-lg font-bold">
                    {(displayName || 'Y')[0].toUpperCase()}
                    {/* Host Leave vs End Meeting for Everyone Modal */}
      {showLeaveModal && (
        <div className="fixed inset-0 z-[110] bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-[#292a2d] border border-slate-700 rounded-2xl p-5 max-w-sm w-full text-white shadow-2xl">
            <h3 className="text-base font-semibold mb-1.5">Leave or end the call?</h3>
            <p className="text-xs text-slate-300 mb-5">
              You can just leave the call or end the meeting for all participants.
            </p>
            <div className="flex flex-col gap-2">
              <button
                onClick={() => {
                  setShowLeaveModal(false);
                  sessionStorage.removeItem('ff_meet_session');
                  socketRef.current?.emit('meet.leave', { roomId });
                  onExit();
                }}
                className="w-full py-2.5 rounded-xl bg-[#3c4043] hover:bg-[#4a4e52] text-xs font-semibold cursor-pointer"
              >
                Just leave the call
              </button>
              <button
                onClick={() => {
                  setShowLeaveModal(false);
                  sessionStorage.removeItem('ff_meet_session');
                  socketRef.current?.emit('meet.end_all', { roomId });
                  onExit();
                }}
                className="w-full py-2.5 rounded-xl bg-[#ea4335] hover:bg-[#d93025] text-xs font-semibold cursor-pointer"
              >
                End meeting for everyone
              </button>
              <button
                onClick={() => setShowLeaveModal(false)}
                className="w-full py-2 rounded-xl text-xs text-slate-400 hover:text-white cursor-pointer"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
                )}
                <span className="absolute bottom-2 left-2 px-2 py-0.5 bg-black/60 rounded-md text-[11px] font-medium flex items-center gap-1">
                  {!camOn && <VideoOff className="w-3 h-3 text-rose-400" />}
                  <span>{displayName} (You)</span>
                </span>
                {/* Host Leave vs End Meeting for Everyone Modal */}
      {showLeaveModal && (
        <div className="fixed inset-0 z-[110] bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-[#292a2d] border border-slate-700 rounded-2xl p-5 max-w-sm w-full text-white shadow-2xl">
            <h3 className="text-base font-semibold mb-1.5">Leave or end the call?</h3>
            <p className="text-xs text-slate-300 mb-5">
              You can just leave the call or end the meeting for all participants.
            </p>
            <div className="flex flex-col gap-2">
              <button
                onClick={() => {
                  setShowLeaveModal(false);
                  sessionStorage.removeItem('ff_meet_session');
                  socketRef.current?.emit('meet.leave', { roomId });
                  onExit();
                }}
                className="w-full py-2.5 rounded-xl bg-[#3c4043] hover:bg-[#4a4e52] text-xs font-semibold cursor-pointer"
              >
                Just leave the call
              </button>
              <button
                onClick={() => {
                  setShowLeaveModal(false);
                  sessionStorage.removeItem('ff_meet_session');
                  socketRef.current?.emit('meet.end_all', { roomId });
                  onExit();
                }}
                className="w-full py-2.5 rounded-xl bg-[#ea4335] hover:bg-[#d93025] text-xs font-semibold cursor-pointer"
              >
                End meeting for everyone
              </button>
              <button
                onClick={() => setShowLeaveModal(false)}
                className="w-full py-2 rounded-xl text-xs text-slate-400 hover:text-white cursor-pointer"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
            )}
            {remoteList
              .filter((p) => activePresenter.type !== 'remote' || p.identity !== activePresenter.peer.identity)
              .map((peer) => (
                <div
                  key={peer.identity}
                  className="w-44 lg:w-full aspect-video relative bg-[#1E293B] border border-slate-700/80 rounded-2xl flex flex-col items-center justify-center overflow-hidden flex-shrink-0"
                >
                  {peer.audioTrack && (
                    <audio
                      autoPlay
                      playsInline
                      ref={(el) => {
                        if (el && peer.audioTrack) peer.audioTrack.attach(el);
                      }}
                    />
                  )}
                  {peer.videoTrack ? (
                    <video
                      autoPlay
                      playsInline
                      muted
                      ref={(el) => {
                        if (el && peer.videoTrack) peer.videoTrack.attach(el);
                      }}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <div className="w-12 h-12 rounded-xl bg-emerald-600 flex items-center justify-center text-lg font-bold">
                      {(peer.name || 'G')[0].toUpperCase()}
                      {/* Host Leave vs End Meeting for Everyone Modal */}
      {showLeaveModal && (
        <div className="fixed inset-0 z-[110] bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-[#292a2d] border border-slate-700 rounded-2xl p-5 max-w-sm w-full text-white shadow-2xl">
            <h3 className="text-base font-semibold mb-1.5">Leave or end the call?</h3>
            <p className="text-xs text-slate-300 mb-5">
              You can just leave the call or end the meeting for all participants.
            </p>
            <div className="flex flex-col gap-2">
              <button
                onClick={() => {
                  setShowLeaveModal(false);
                  sessionStorage.removeItem('ff_meet_session');
                  socketRef.current?.emit('meet.leave', { roomId });
                  onExit();
                }}
                className="w-full py-2.5 rounded-xl bg-[#3c4043] hover:bg-[#4a4e52] text-xs font-semibold cursor-pointer"
              >
                Just leave the call
              </button>
              <button
                onClick={() => {
                  setShowLeaveModal(false);
                  sessionStorage.removeItem('ff_meet_session');
                  socketRef.current?.emit('meet.end_all', { roomId });
                  onExit();
                }}
                className="w-full py-2.5 rounded-xl bg-[#ea4335] hover:bg-[#d93025] text-xs font-semibold cursor-pointer"
              >
                End meeting for everyone
              </button>
              <button
                onClick={() => setShowLeaveModal(false)}
                className="w-full py-2 rounded-xl text-xs text-slate-400 hover:text-white cursor-pointer"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
                  )}
                  <span className="absolute bottom-2 left-2 px-2 py-0.5 bg-black/60 rounded-md text-[11px] font-medium flex items-center gap-1">
                    {!peer.videoTrack && <VideoOff className="w-3 h-3 text-rose-400" />}
                    <span>{peer.name}</span>
                  </span>
                  {raisedHands[peer.identity] && (
                    <span className="absolute top-2 left-2 px-2 py-0.5 bg-amber-500 text-slate-950 rounded-full text-[10px] font-semibold flex items-center gap-1 shadow">
                      <Hand className="w-3 h-3" /> Hand
                    </span>
                  )}
                  {(isHost || savedSession?.isHost) && (
                    <button
                      onClick={() => handleBlockUser(peer.identity)}
                      title="Remove & block from meeting"
                      className="absolute top-2 right-2 p-1.5 rounded-full bg-black/60 hover:bg-rose-600 text-white cursor-pointer transition-colors"
                    >
                      <UserX className="w-3.5 h-3.5" />
                    </button>
                  )}
                  {/* Host Leave vs End Meeting for Everyone Modal */}
      {showLeaveModal && (
        <div className="fixed inset-0 z-[110] bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-[#292a2d] border border-slate-700 rounded-2xl p-5 max-w-sm w-full text-white shadow-2xl">
            <h3 className="text-base font-semibold mb-1.5">Leave or end the call?</h3>
            <p className="text-xs text-slate-300 mb-5">
              You can just leave the call or end the meeting for all participants.
            </p>
            <div className="flex flex-col gap-2">
              <button
                onClick={() => {
                  setShowLeaveModal(false);
                  sessionStorage.removeItem('ff_meet_session');
                  socketRef.current?.emit('meet.leave', { roomId });
                  onExit();
                }}
                className="w-full py-2.5 rounded-xl bg-[#3c4043] hover:bg-[#4a4e52] text-xs font-semibold cursor-pointer"
              >
                Just leave the call
              </button>
              <button
                onClick={() => {
                  setShowLeaveModal(false);
                  sessionStorage.removeItem('ff_meet_session');
                  socketRef.current?.emit('meet.end_all', { roomId });
                  onExit();
                }}
                className="w-full py-2.5 rounded-xl bg-[#ea4335] hover:bg-[#d93025] text-xs font-semibold cursor-pointer"
              >
                End meeting for everyone
              </button>
              <button
                onClick={() => setShowLeaveModal(false)}
                className="w-full py-2 rounded-xl text-xs text-slate-400 hover:text-white cursor-pointer"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
              ))}
            {/* Host Leave vs End Meeting for Everyone Modal */}
      {showLeaveModal && (
        <div className="fixed inset-0 z-[110] bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-[#292a2d] border border-slate-700 rounded-2xl p-5 max-w-sm w-full text-white shadow-2xl">
            <h3 className="text-base font-semibold mb-1.5">Leave or end the call?</h3>
            <p className="text-xs text-slate-300 mb-5">
              You can just leave the call or end the meeting for all participants.
            </p>
            <div className="flex flex-col gap-2">
              <button
                onClick={() => {
                  setShowLeaveModal(false);
                  sessionStorage.removeItem('ff_meet_session');
                  socketRef.current?.emit('meet.leave', { roomId });
                  onExit();
                }}
                className="w-full py-2.5 rounded-xl bg-[#3c4043] hover:bg-[#4a4e52] text-xs font-semibold cursor-pointer"
              >
                Just leave the call
              </button>
              <button
                onClick={() => {
                  setShowLeaveModal(false);
                  sessionStorage.removeItem('ff_meet_session');
                  socketRef.current?.emit('meet.end_all', { roomId });
                  onExit();
                }}
                className="w-full py-2.5 rounded-xl bg-[#ea4335] hover:bg-[#d93025] text-xs font-semibold cursor-pointer"
              >
                End meeting for everyone
              </button>
              <button
                onClick={() => setShowLeaveModal(false)}
                className="w-full py-2 rounded-xl text-xs text-slate-400 hover:text-white cursor-pointer"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
        </main>
      ) : (
      <main
        className={`flex-1 p-2.5 sm:p-4 overflow-y-auto grid gap-2.5 sm:gap-4 min-h-0 ${
          participantCount <= 1
            ? 'grid-cols-1 max-w-3xl mx-auto w-full'
            : participantCount <= 4
            ? 'grid-cols-2'
            : 'grid-cols-2 lg:grid-cols-3'
        }`}
      >
        {/* Local Tile */}
        <div
          className={`relative bg-[#1E293B] rounded-2xl flex flex-col items-center justify-center overflow-hidden transition-all ${
            activeSpeakers[roomRef.current?.localParticipant?.identity || '']
              ? 'border-2 border-[#8ab4f8] ring-2 ring-[#8ab4f8]/40'
              : 'border border-slate-700/80'
          } ${
            screenOn
              ? 'min-h-[220px] lg:col-span-3 lg:order-first bg-black'
              : hasPresenter
              ? 'aspect-video self-center max-h-48'
              : 'min-h-[160px] sm:min-h-[220px]'
          }`}
        >
          {screenOn ? (
            <video ref={screenVideoRef} autoPlay muted playsInline className="w-full h-full object-contain" />
          ) : camOn ? (
            <video ref={localVideoRef} autoPlay muted playsInline className="w-full h-full object-cover" />
          ) : (
            <div className="w-16 h-16 rounded-2xl bg-indigo-600 flex items-center justify-center text-2xl font-bold">
              {(displayName || 'Y')[0].toUpperCase()}
              {/* Host Leave vs End Meeting for Everyone Modal */}
      {showLeaveModal && (
        <div className="fixed inset-0 z-[110] bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-[#292a2d] border border-slate-700 rounded-2xl p-5 max-w-sm w-full text-white shadow-2xl">
            <h3 className="text-base font-semibold mb-1.5">Leave or end the call?</h3>
            <p className="text-xs text-slate-300 mb-5">
              You can just leave the call or end the meeting for all participants.
            </p>
            <div className="flex flex-col gap-2">
              <button
                onClick={() => {
                  setShowLeaveModal(false);
                  sessionStorage.removeItem('ff_meet_session');
                  socketRef.current?.emit('meet.leave', { roomId });
                  onExit();
                }}
                className="w-full py-2.5 rounded-xl bg-[#3c4043] hover:bg-[#4a4e52] text-xs font-semibold cursor-pointer"
              >
                Just leave the call
              </button>
              <button
                onClick={() => {
                  setShowLeaveModal(false);
                  sessionStorage.removeItem('ff_meet_session');
                  socketRef.current?.emit('meet.end_all', { roomId });
                  onExit();
                }}
                className="w-full py-2.5 rounded-xl bg-[#ea4335] hover:bg-[#d93025] text-xs font-semibold cursor-pointer"
              >
                End meeting for everyone
              </button>
              <button
                onClick={() => setShowLeaveModal(false)}
                className="w-full py-2 rounded-xl text-xs text-slate-400 hover:text-white cursor-pointer"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
          )}
          <span className="absolute bottom-3 left-3 px-2.5 py-1 bg-black/60 rounded-lg text-xs font-medium flex items-center gap-1.5">
            {micOn ? (
              <Mic
                className={`w-3.5 h-3.5 ${
                  activeSpeakers[roomRef.current?.localParticipant?.identity || '']
                    ? 'text-[#8ab4f8] animate-pulse'
                    : 'text-emerald-400'
                }`}
              />
            ) : (
              <MicOff className="w-3.5 h-3.5 text-rose-400" />
            )}
            {!camOn && !screenOn && <VideoOff className="w-3.5 h-3.5 text-rose-400" />}
            <span>{displayName} (You)</span>
          </span>
          <button
            onClick={() => setPinnedId((p) => (p === 'local' ? null : 'local'))}
            title={pinnedId === 'local' ? 'Unpin' : 'Pin to screen'}
            className="absolute top-3 right-3 p-2 rounded-full bg-black/60 hover:bg-[#8ab4f8] hover:text-[#202124] text-white cursor-pointer transition-colors"
          >
            {pinnedId === 'local' ? <PinOff className="w-4 h-4" /> : <Pin className="w-4 h-4" />}
          </button>
          {handRaised && (
            <span className="absolute top-3 left-3 px-2.5 py-1 bg-amber-500 text-slate-950 rounded-full text-xs font-semibold flex items-center gap-1 shadow-lg">
              <Hand className="w-3.5 h-3.5" /> Hand raised
            </span>
          )}
          {/* Host Leave vs End Meeting for Everyone Modal */}
      {showLeaveModal && (
        <div className="fixed inset-0 z-[110] bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-[#292a2d] border border-slate-700 rounded-2xl p-5 max-w-sm w-full text-white shadow-2xl">
            <h3 className="text-base font-semibold mb-1.5">Leave or end the call?</h3>
            <p className="text-xs text-slate-300 mb-5">
              You can just leave the call or end the meeting for all participants.
            </p>
            <div className="flex flex-col gap-2">
              <button
                onClick={() => {
                  setShowLeaveModal(false);
                  sessionStorage.removeItem('ff_meet_session');
                  socketRef.current?.emit('meet.leave', { roomId });
                  onExit();
                }}
                className="w-full py-2.5 rounded-xl bg-[#3c4043] hover:bg-[#4a4e52] text-xs font-semibold cursor-pointer"
              >
                Just leave the call
              </button>
              <button
                onClick={() => {
                  setShowLeaveModal(false);
                  sessionStorage.removeItem('ff_meet_session');
                  socketRef.current?.emit('meet.end_all', { roomId });
                  onExit();
                }}
                className="w-full py-2.5 rounded-xl bg-[#ea4335] hover:bg-[#d93025] text-xs font-semibold cursor-pointer"
              >
                End meeting for everyone
              </button>
              <button
                onClick={() => setShowLeaveModal(false)}
                className="w-full py-2 rounded-xl text-xs text-slate-400 hover:text-white cursor-pointer"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}
    </div>

        {/* Remote Tiles (LiveKit SFU, with Socket.IO peers fallback) */}
        {(lkPeers.length > 0
          ? lkPeers
          : peers
              .filter((p) => p.id !== socketRef.current?.id)
              .map((p) => ({
                identity: p.id,
                name: p.name,
                videoTrack: null,
                audioTrack: null,
                isScreenShare: false,
              }))
        ).map((peer) => (
          <div
            key={peer.identity}
            className={`relative bg-[#1E293B] border border-slate-700/80 rounded-2xl flex flex-col items-center justify-center overflow-hidden ${
              peer.isScreenShare
                ? 'min-h-[220px] lg:col-span-3 lg:order-first bg-black'
                : hasPresenter
                ? 'aspect-video self-center max-h-48'
                : 'min-h-[220px]'
            }`}
          >
            {peer.audioTrack && (
              <audio
                autoPlay
                playsInline
                ref={(el) => {
                  if (el && peer.audioTrack) peer.audioTrack.attach(el);
                }}
              />
            )}
            {peer.videoTrack ? (
              <video
                autoPlay
                playsInline
                muted
                ref={(el) => {
                  if (el && peer.videoTrack) peer.videoTrack.attach(el);
                }}
                className={`w-full h-full ${peer.isScreenShare ? 'object-contain bg-black' : 'object-cover'}`}
              />
            ) : (
              <div className="w-16 h-16 rounded-2xl bg-emerald-600 flex items-center justify-center text-2xl font-bold">
                {(peer.name || 'G')[0].toUpperCase()}
                {/* Host Leave vs End Meeting for Everyone Modal */}
      {showLeaveModal && (
        <div className="fixed inset-0 z-[110] bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-[#292a2d] border border-slate-700 rounded-2xl p-5 max-w-sm w-full text-white shadow-2xl">
            <h3 className="text-base font-semibold mb-1.5">Leave or end the call?</h3>
            <p className="text-xs text-slate-300 mb-5">
              You can just leave the call or end the meeting for all participants.
            </p>
            <div className="flex flex-col gap-2">
              <button
                onClick={() => {
                  setShowLeaveModal(false);
                  sessionStorage.removeItem('ff_meet_session');
                  socketRef.current?.emit('meet.leave', { roomId });
                  onExit();
                }}
                className="w-full py-2.5 rounded-xl bg-[#3c4043] hover:bg-[#4a4e52] text-xs font-semibold cursor-pointer"
              >
                Just leave the call
              </button>
              <button
                onClick={() => {
                  setShowLeaveModal(false);
                  sessionStorage.removeItem('ff_meet_session');
                  socketRef.current?.emit('meet.end_all', { roomId });
                  onExit();
                }}
                className="w-full py-2.5 rounded-xl bg-[#ea4335] hover:bg-[#d93025] text-xs font-semibold cursor-pointer"
              >
                End meeting for everyone
              </button>
              <button
                onClick={() => setShowLeaveModal(false)}
                className="w-full py-2 rounded-xl text-xs text-slate-400 hover:text-white cursor-pointer"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
            )}
            <span className="absolute bottom-3 left-3 px-2.5 py-1 bg-black/60 rounded-lg text-xs font-medium flex items-center gap-1.5">
              {peer.audioTrack ? <Mic className="w-3.5 h-3.5 text-emerald-400" /> : <MicOff className="w-3.5 h-3.5 text-rose-400" />}
              {!peer.videoTrack && <VideoOff className="w-3.5 h-3.5 text-rose-400" />}
              <span>{peer.name}</span>
            </span>
            {raisedHands[peer.identity] && (
              <span className="absolute top-3 left-3 px-2.5 py-1 bg-amber-500 text-slate-950 rounded-full text-xs font-semibold flex items-center gap-1 shadow-lg">
                <Hand className="w-3.5 h-3.5" /> Hand raised
              </span>
            )}
            {(isHost || savedSession?.isHost) && (
              <button
                onClick={() => handleBlockUser(peer.identity)}
                title="Remove & block from meeting"
                className="absolute top-3 right-3 p-2 rounded-full bg-black/60 hover:bg-rose-600 text-white cursor-pointer transition-colors"
              >
                <UserX className="w-4 h-4" />
              </button>
            )}
            <button
              onClick={() => setPinnedId((p) => (p === peer.identity ? null : peer.identity))}
              title={pinnedId === peer.identity ? 'Unpin' : 'Pin to screen'}
              className={`absolute top-3 ${isHost || savedSession?.isHost ? 'right-12' : 'right-3'} p-2 rounded-full bg-black/60 hover:bg-[#8ab4f8] hover:text-[#202124] text-white cursor-pointer transition-colors`}
            >
              {pinnedId === peer.identity ? <PinOff className="w-4 h-4" /> : <Pin className="w-4 h-4" />}
            </button>
            {/* Host Leave vs End Meeting for Everyone Modal */}
      {showLeaveModal && (
        <div className="fixed inset-0 z-[110] bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-[#292a2d] border border-slate-700 rounded-2xl p-5 max-w-sm w-full text-white shadow-2xl">
            <h3 className="text-base font-semibold mb-1.5">Leave or end the call?</h3>
            <p className="text-xs text-slate-300 mb-5">
              You can just leave the call or end the meeting for all participants.
            </p>
            <div className="flex flex-col gap-2">
              <button
                onClick={() => {
                  setShowLeaveModal(false);
                  sessionStorage.removeItem('ff_meet_session');
                  socketRef.current?.emit('meet.leave', { roomId });
                  onExit();
                }}
                className="w-full py-2.5 rounded-xl bg-[#3c4043] hover:bg-[#4a4e52] text-xs font-semibold cursor-pointer"
              >
                Just leave the call
              </button>
              <button
                onClick={() => {
                  setShowLeaveModal(false);
                  sessionStorage.removeItem('ff_meet_session');
                  socketRef.current?.emit('meet.end_all', { roomId });
                  onExit();
                }}
                className="w-full py-2.5 rounded-xl bg-[#ea4335] hover:bg-[#d93025] text-xs font-semibold cursor-pointer"
              >
                End meeting for everyone
              </button>
              <button
                onClick={() => setShowLeaveModal(false)}
                className="w-full py-2 rounded-xl text-xs text-slate-400 hover:text-white cursor-pointer"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
        ))}
      </main>
      )}

      {/* Google Meet Live Captions / Translation Bar */}
      {captionsOn && captionLine && (
        <div className="mx-auto mb-2 px-4 py-2 max-w-2xl bg-black/80 border border-slate-700/80 rounded-xl text-center text-sm text-white shadow-xl">
          <span className="font-semibold text-[#8ab4f8] mr-1.5">{captionLine.sender}:</span>
          <span>{captionLine.text}</span>
          {/* Host Leave vs End Meeting for Everyone Modal */}
      {showLeaveModal && (
        <div className="fixed inset-0 z-[110] bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-[#292a2d] border border-slate-700 rounded-2xl p-5 max-w-sm w-full text-white shadow-2xl">
            <h3 className="text-base font-semibold mb-1.5">Leave or end the call?</h3>
            <p className="text-xs text-slate-300 mb-5">
              You can just leave the call or end the meeting for all participants.
            </p>
            <div className="flex flex-col gap-2">
              <button
                onClick={() => {
                  setShowLeaveModal(false);
                  sessionStorage.removeItem('ff_meet_session');
                  socketRef.current?.emit('meet.leave', { roomId });
                  onExit();
                }}
                className="w-full py-2.5 rounded-xl bg-[#3c4043] hover:bg-[#4a4e52] text-xs font-semibold cursor-pointer"
              >
                Just leave the call
              </button>
              <button
                onClick={() => {
                  setShowLeaveModal(false);
                  sessionStorage.removeItem('ff_meet_session');
                  socketRef.current?.emit('meet.end_all', { roomId });
                  onExit();
                }}
                className="w-full py-2.5 rounded-xl bg-[#ea4335] hover:bg-[#d93025] text-xs font-semibold cursor-pointer"
              >
                End meeting for everyone
              </button>
              <button
                onClick={() => setShowLeaveModal(false)}
                className="w-full py-2 rounded-xl text-xs text-slate-400 hover:text-white cursor-pointer"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
      )}

      {/* Bottom Controls (Google Meet Style) */}
      <footer className="h-20 px-3 sm:px-6 flex items-center justify-between flex-shrink-0 relative">
        <div className="hidden md:flex items-center gap-2 text-xs text-slate-300 font-medium min-w-[140px]">
          <span className="truncate">{roomId}</span>
          {/* Host Leave vs End Meeting for Everyone Modal */}
      {showLeaveModal && (
        <div className="fixed inset-0 z-[110] bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-[#292a2d] border border-slate-700 rounded-2xl p-5 max-w-sm w-full text-white shadow-2xl">
            <h3 className="text-base font-semibold mb-1.5">Leave or end the call?</h3>
            <p className="text-xs text-slate-300 mb-5">
              You can just leave the call or end the meeting for all participants.
            </p>
            <div className="flex flex-col gap-2">
              <button
                onClick={() => {
                  setShowLeaveModal(false);
                  sessionStorage.removeItem('ff_meet_session');
                  socketRef.current?.emit('meet.leave', { roomId });
                  onExit();
                }}
                className="w-full py-2.5 rounded-xl bg-[#3c4043] hover:bg-[#4a4e52] text-xs font-semibold cursor-pointer"
              >
                Just leave the call
              </button>
              <button
                onClick={() => {
                  setShowLeaveModal(false);
                  sessionStorage.removeItem('ff_meet_session');
                  socketRef.current?.emit('meet.end_all', { roomId });
                  onExit();
                }}
                className="w-full py-2.5 rounded-xl bg-[#ea4335] hover:bg-[#d93025] text-xs font-semibold cursor-pointer"
              >
                End meeting for everyone
              </button>
              <button
                onClick={() => setShowLeaveModal(false)}
                className="w-full py-2 rounded-xl text-xs text-slate-400 hover:text-white cursor-pointer"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}
    </div>

        <div className="flex items-center justify-center gap-2 sm:gap-3 mx-auto">
          <button
            onClick={toggleMic}
            className={`w-11 h-11 sm:w-12 sm:h-12 rounded-full flex items-center justify-center cursor-pointer transition-colors ${
              micOn ? 'bg-[#3c4043] hover:bg-[#4a4e52] text-white' : 'bg-[#ea4335] hover:bg-[#d93025] text-white'
            }`}
            title={micOn ? 'Mute Mic' : 'Unmute Mic'}
          >
            {micOn ? <Mic className="w-5 h-5" /> : <MicOff className="w-5 h-5" />}
          </button>
          <button
            onClick={toggleCam}
            className={`w-11 h-11 sm:w-12 sm:h-12 rounded-full flex items-center justify-center cursor-pointer transition-colors ${
              camOn ? 'bg-[#3c4043] hover:bg-[#4a4e52] text-white' : 'bg-[#ea4335] hover:bg-[#d93025] text-white'
            }`}
            title={camOn ? 'Turn Off Camera' : 'Turn On Camera'}
          >
            {camOn ? <Video className="w-5 h-5" /> : <VideoOff className="w-5 h-5" />}
          </button>
          <button
            onClick={toggleScreenShare}
            className={`w-11 h-11 sm:w-12 sm:h-12 rounded-full flex items-center justify-center cursor-pointer transition-colors ${
              screenOn ? 'bg-[#8ab4f8] text-[#202124]' : 'bg-[#3c4043] hover:bg-[#4a4e52] text-white'
            }`}
            title="Share Screen"
          >
            <MonitorUp className="w-5 h-5" />
          </button>
          <button
            onClick={toggleHandRaise}
            className={`w-11 h-11 sm:w-12 sm:h-12 rounded-full flex items-center justify-center cursor-pointer transition-colors ${
              handRaised ? 'bg-[#8ab4f8] text-[#202124]' : 'bg-[#3c4043] hover:bg-[#4a4e52] text-white'
            }`}
            title={handRaised ? 'Lower Hand' : 'Raise Hand'}
          >
            <Hand className="w-5 h-5" />
          </button>
          <div className="relative">
            <button
              onClick={() => setShowReactions((v) => !v)}
              className="w-11 h-11 sm:w-12 sm:h-12 rounded-full bg-[#3c4043] hover:bg-[#4a4e52] flex items-center justify-center cursor-pointer transition-colors"
              title="Send Reaction"
            >
              <Smile className="w-5 h-5" />
            </button>
            {showReactions && (
              <div className="absolute bottom-14 left-1/2 -translate-x-1/2 bg-[#2d2e30] border border-slate-700 rounded-full px-3 py-1.5 flex gap-1 shadow-2xl z-50">
                {['👍', '🎉', '❤️', '😂', '👏', '🔥'].map((e) => (
                  <button
                    key={e}
                    onClick={() => sendReaction(e)}
                    className="p-1.5 hover:bg-white/10 rounded-full text-xl cursor-pointer"
                  >
                    {e}
                  </button>
                ))}
                {/* Host Leave vs End Meeting for Everyone Modal */}
      {showLeaveModal && (
        <div className="fixed inset-0 z-[110] bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-[#292a2d] border border-slate-700 rounded-2xl p-5 max-w-sm w-full text-white shadow-2xl">
            <h3 className="text-base font-semibold mb-1.5">Leave or end the call?</h3>
            <p className="text-xs text-slate-300 mb-5">
              You can just leave the call or end the meeting for all participants.
            </p>
            <div className="flex flex-col gap-2">
              <button
                onClick={() => {
                  setShowLeaveModal(false);
                  sessionStorage.removeItem('ff_meet_session');
                  socketRef.current?.emit('meet.leave', { roomId });
                  onExit();
                }}
                className="w-full py-2.5 rounded-xl bg-[#3c4043] hover:bg-[#4a4e52] text-xs font-semibold cursor-pointer"
              >
                Just leave the call
              </button>
              <button
                onClick={() => {
                  setShowLeaveModal(false);
                  sessionStorage.removeItem('ff_meet_session');
                  socketRef.current?.emit('meet.end_all', { roomId });
                  onExit();
                }}
                className="w-full py-2.5 rounded-xl bg-[#ea4335] hover:bg-[#d93025] text-xs font-semibold cursor-pointer"
              >
                End meeting for everyone
              </button>
              <button
                onClick={() => setShowLeaveModal(false)}
                className="w-full py-2 rounded-xl text-xs text-slate-400 hover:text-white cursor-pointer"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
            )}
            {/* Host Leave vs End Meeting for Everyone Modal */}
      {showLeaveModal && (
        <div className="fixed inset-0 z-[110] bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-[#292a2d] border border-slate-700 rounded-2xl p-5 max-w-sm w-full text-white shadow-2xl">
            <h3 className="text-base font-semibold mb-1.5">Leave or end the call?</h3>
            <p className="text-xs text-slate-300 mb-5">
              You can just leave the call or end the meeting for all participants.
            </p>
            <div className="flex flex-col gap-2">
              <button
                onClick={() => {
                  setShowLeaveModal(false);
                  sessionStorage.removeItem('ff_meet_session');
                  socketRef.current?.emit('meet.leave', { roomId });
                  onExit();
                }}
                className="w-full py-2.5 rounded-xl bg-[#3c4043] hover:bg-[#4a4e52] text-xs font-semibold cursor-pointer"
              >
                Just leave the call
              </button>
              <button
                onClick={() => {
                  setShowLeaveModal(false);
                  sessionStorage.removeItem('ff_meet_session');
                  socketRef.current?.emit('meet.end_all', { roomId });
                  onExit();
                }}
                className="w-full py-2.5 rounded-xl bg-[#ea4335] hover:bg-[#d93025] text-xs font-semibold cursor-pointer"
              >
                End meeting for everyone
              </button>
              <button
                onClick={() => setShowLeaveModal(false)}
                className="w-full py-2 rounded-xl text-xs text-slate-400 hover:text-white cursor-pointer"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
          <div className="relative">
            <button
              onClick={() => {
                if (!captionsOn) {
                  setCaptionsOn(true);
                  setShowLangMenu(true);
                } else {
                  setShowLangMenu((v) => !v);
                }
              }}
              className={`w-11 h-11 sm:w-12 sm:h-12 rounded-full flex items-center justify-center cursor-pointer transition-colors ${
                captionsOn ? 'bg-[#8ab4f8] text-[#202124]' : 'bg-[#3c4043] hover:bg-[#4a4e52] text-white'
              }`}
              title="Live Captions & Translation"
            >
              <Captions className="w-5 h-5" />
            </button>
            {showLangMenu && (
              <div className="absolute bottom-14 left-1/2 -translate-x-1/2 bg-[#2d2e30] border border-slate-700 rounded-2xl p-2 w-40 shadow-2xl z-50 space-y-1">
                <div className="text-[10px] font-semibold text-slate-400 px-2 py-0.5 uppercase">Translate to</div>
                {['English', 'Hindi', 'Spanish', 'French', 'German', 'Japanese'].map((lang) => (
                  <button
                    key={lang}
                    onClick={() => {
                      setTargetLang(lang);
                      setCaptionsOn(true);
                      setShowLangMenu(false);
                    }}
                    className={`w-full text-left px-2.5 py-1.5 rounded-lg text-xs cursor-pointer ${
                      targetLang === lang && captionsOn ? 'bg-[#8ab4f8] text-[#202124] font-semibold' : 'text-slate-200 hover:bg-white/10'
                    }`}
                  >
                    {lang}
                  </button>
                ))}
                <button
                  onClick={() => {
                    setCaptionsOn(false);
                    setCaptionLine(null);
                    setShowLangMenu(false);
                  }}
                  className="w-full text-left px-2.5 py-1.5 rounded-lg text-xs text-rose-400 hover:bg-white/10 cursor-pointer border-t border-slate-700 mt-1 pt-1.5"
                >
                  Turn off captions
                </button>
                {/* Host Leave vs End Meeting for Everyone Modal */}
      {showLeaveModal && (
        <div className="fixed inset-0 z-[110] bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-[#292a2d] border border-slate-700 rounded-2xl p-5 max-w-sm w-full text-white shadow-2xl">
            <h3 className="text-base font-semibold mb-1.5">Leave or end the call?</h3>
            <p className="text-xs text-slate-300 mb-5">
              You can just leave the call or end the meeting for all participants.
            </p>
            <div className="flex flex-col gap-2">
              <button
                onClick={() => {
                  setShowLeaveModal(false);
                  sessionStorage.removeItem('ff_meet_session');
                  socketRef.current?.emit('meet.leave', { roomId });
                  onExit();
                }}
                className="w-full py-2.5 rounded-xl bg-[#3c4043] hover:bg-[#4a4e52] text-xs font-semibold cursor-pointer"
              >
                Just leave the call
              </button>
              <button
                onClick={() => {
                  setShowLeaveModal(false);
                  sessionStorage.removeItem('ff_meet_session');
                  socketRef.current?.emit('meet.end_all', { roomId });
                  onExit();
                }}
                className="w-full py-2.5 rounded-xl bg-[#ea4335] hover:bg-[#d93025] text-xs font-semibold cursor-pointer"
              >
                End meeting for everyone
              </button>
              <button
                onClick={() => setShowLeaveModal(false)}
                className="w-full py-2 rounded-xl text-xs text-slate-400 hover:text-white cursor-pointer"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
            )}
            {/* Host Leave vs End Meeting for Everyone Modal */}
      {showLeaveModal && (
        <div className="fixed inset-0 z-[110] bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-[#292a2d] border border-slate-700 rounded-2xl p-5 max-w-sm w-full text-white shadow-2xl">
            <h3 className="text-base font-semibold mb-1.5">Leave or end the call?</h3>
            <p className="text-xs text-slate-300 mb-5">
              You can just leave the call or end the meeting for all participants.
            </p>
            <div className="flex flex-col gap-2">
              <button
                onClick={() => {
                  setShowLeaveModal(false);
                  sessionStorage.removeItem('ff_meet_session');
                  socketRef.current?.emit('meet.leave', { roomId });
                  onExit();
                }}
                className="w-full py-2.5 rounded-xl bg-[#3c4043] hover:bg-[#4a4e52] text-xs font-semibold cursor-pointer"
              >
                Just leave the call
              </button>
              <button
                onClick={() => {
                  setShowLeaveModal(false);
                  sessionStorage.removeItem('ff_meet_session');
                  socketRef.current?.emit('meet.end_all', { roomId });
                  onExit();
                }}
                className="w-full py-2.5 rounded-xl bg-[#ea4335] hover:bg-[#d93025] text-xs font-semibold cursor-pointer"
              >
                End meeting for everyone
              </button>
              <button
                onClick={() => setShowLeaveModal(false)}
                className="w-full py-2 rounded-xl text-xs text-slate-400 hover:text-white cursor-pointer"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
          <button
            onClick={() => {
              if (isHost || savedSession?.isHost) {
                setShowLeaveModal(true);
              } else {
                sessionStorage.removeItem('ff_meet_session');
                socketRef.current?.emit('meet.leave', { roomId });
                onExit();
              }
            }}
            className="h-11 sm:h-12 px-4 sm:px-5 rounded-full bg-[#ea4335] hover:bg-[#d93025] font-medium text-sm flex items-center gap-2 cursor-pointer"
            title="Leave call"
          >
            <PhoneOff className="w-5 h-5" />
          </button>
          {/* Host Leave vs End Meeting for Everyone Modal */}
      {showLeaveModal && (
        <div className="fixed inset-0 z-[110] bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-[#292a2d] border border-slate-700 rounded-2xl p-5 max-w-sm w-full text-white shadow-2xl">
            <h3 className="text-base font-semibold mb-1.5">Leave or end the call?</h3>
            <p className="text-xs text-slate-300 mb-5">
              You can just leave the call or end the meeting for all participants.
            </p>
            <div className="flex flex-col gap-2">
              <button
                onClick={() => {
                  setShowLeaveModal(false);
                  sessionStorage.removeItem('ff_meet_session');
                  socketRef.current?.emit('meet.leave', { roomId });
                  onExit();
                }}
                className="w-full py-2.5 rounded-xl bg-[#3c4043] hover:bg-[#4a4e52] text-xs font-semibold cursor-pointer"
              >
                Just leave the call
              </button>
              <button
                onClick={() => {
                  setShowLeaveModal(false);
                  sessionStorage.removeItem('ff_meet_session');
                  socketRef.current?.emit('meet.end_all', { roomId });
                  onExit();
                }}
                className="w-full py-2.5 rounded-xl bg-[#ea4335] hover:bg-[#d93025] text-xs font-semibold cursor-pointer"
              >
                End meeting for everyone
              </button>
              <button
                onClick={() => setShowLeaveModal(false)}
                className="w-full py-2 rounded-xl text-xs text-slate-400 hover:text-white cursor-pointer"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}
    </div>

        <div className="hidden md:flex items-center justify-end gap-2 text-xs text-slate-300 min-w-[140px]">
          <button
            onClick={() => {
              setPeopleOpen((v) => !v);
              setChatOpen(false);
            }}
            className={`relative p-2.5 rounded-full cursor-pointer transition-colors ${
              peopleOpen ? 'bg-[#8ab4f8] text-[#202124]' : 'hover:bg-[#3c4043] text-slate-200'
            }`}
            title="Show everyone"
          >
            <Users className="w-5 h-5" />
          </button>
          <button
            onClick={() => {
              setChatOpen((v) => !v);
              setPeopleOpen(false);
              setUnreadChat(0);
            }}
            className={`relative p-2.5 rounded-full cursor-pointer transition-colors ${
              chatOpen ? 'bg-[#8ab4f8] text-[#202124]' : 'hover:bg-[#3c4043] text-slate-200'
            }`}
            title="In-call messages"
          >
            <MessageSquare className="w-5 h-5" />
            {!chatOpen && unreadChat > 0 && (
              <span className="absolute -top-0.5 -right-0.5 w-4 h-4 rounded-full bg-[#ea4335] text-white text-[10px] font-bold flex items-center justify-center">
                {unreadChat}
              </span>
            )}
          </button>
          {/* Host Leave vs End Meeting for Everyone Modal */}
      {showLeaveModal && (
        <div className="fixed inset-0 z-[110] bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-[#292a2d] border border-slate-700 rounded-2xl p-5 max-w-sm w-full text-white shadow-2xl">
            <h3 className="text-base font-semibold mb-1.5">Leave or end the call?</h3>
            <p className="text-xs text-slate-300 mb-5">
              You can just leave the call or end the meeting for all participants.
            </p>
            <div className="flex flex-col gap-2">
              <button
                onClick={() => {
                  setShowLeaveModal(false);
                  sessionStorage.removeItem('ff_meet_session');
                  socketRef.current?.emit('meet.leave', { roomId });
                  onExit();
                }}
                className="w-full py-2.5 rounded-xl bg-[#3c4043] hover:bg-[#4a4e52] text-xs font-semibold cursor-pointer"
              >
                Just leave the call
              </button>
              <button
                onClick={() => {
                  setShowLeaveModal(false);
                  sessionStorage.removeItem('ff_meet_session');
                  socketRef.current?.emit('meet.end_all', { roomId });
                  onExit();
                }}
                className="w-full py-2.5 rounded-xl bg-[#ea4335] hover:bg-[#d93025] text-xs font-semibold cursor-pointer"
              >
                End meeting for everyone
              </button>
              <button
                onClick={() => setShowLeaveModal(false)}
                className="w-full py-2 rounded-xl text-xs text-slate-400 hover:text-white cursor-pointer"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
      </footer>

      {/* Mobile Chat Toggle (floating top-right below header) */}
      <button
        onClick={() => {
          setChatOpen((v) => !v);
          setUnreadChat(0);
        }}
        className="md:hidden fixed bottom-24 right-4 z-[85] w-11 h-11 rounded-full bg-[#3c4043] border border-slate-600 text-white flex items-center justify-center shadow-xl cursor-pointer"
        title="In-call messages"
      >
        <MessageSquare className="w-5 h-5" />
        {!chatOpen && unreadChat > 0 && (
          <span className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-[#ea4335] text-white text-[10px] font-bold flex items-center justify-center">
            {unreadChat}
          </span>
        )}
      </button>

      {/* Google Meet People / Participants Drawer */}
      {peopleOpen && (
        <aside className="fixed inset-y-0 right-0 z-[95] w-full sm:w-80 bg-[#292a2d] border-l border-slate-700/80 flex flex-col shadow-2xl">
          <div className="h-14 px-4 border-b border-slate-700/80 flex items-center justify-between">
            <span className="font-semibold text-sm">People ({participantCount})</span>
            <div className="flex items-center gap-2">
              {(isHost || savedSession?.isHost) && remoteList.length > 0 && (
                <button
                  onClick={() => handleMuteParticipant('all')}
                  className="px-2.5 py-1 rounded-full bg-[#3c4043] hover:bg-[#4a4e52] text-[11px] font-medium text-slate-200 cursor-pointer"
                  title="Mute all participants"
                >
                  Mute all
                </button>
              )}
              <button
                onClick={() => setPeopleOpen(false)}
                className="p-1.5 rounded-full hover:bg-white/10 text-slate-300 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
              {/* Host Leave vs End Meeting for Everyone Modal */}
      {showLeaveModal && (
        <div className="fixed inset-0 z-[110] bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-[#292a2d] border border-slate-700 rounded-2xl p-5 max-w-sm w-full text-white shadow-2xl">
            <h3 className="text-base font-semibold mb-1.5">Leave or end the call?</h3>
            <p className="text-xs text-slate-300 mb-5">
              You can just leave the call or end the meeting for all participants.
            </p>
            <div className="flex flex-col gap-2">
              <button
                onClick={() => {
                  setShowLeaveModal(false);
                  sessionStorage.removeItem('ff_meet_session');
                  socketRef.current?.emit('meet.leave', { roomId });
                  onExit();
                }}
                className="w-full py-2.5 rounded-xl bg-[#3c4043] hover:bg-[#4a4e52] text-xs font-semibold cursor-pointer"
              >
                Just leave the call
              </button>
              <button
                onClick={() => {
                  setShowLeaveModal(false);
                  sessionStorage.removeItem('ff_meet_session');
                  socketRef.current?.emit('meet.end_all', { roomId });
                  onExit();
                }}
                className="w-full py-2.5 rounded-xl bg-[#ea4335] hover:bg-[#d93025] text-xs font-semibold cursor-pointer"
              >
                End meeting for everyone
              </button>
              <button
                onClick={() => setShowLeaveModal(false)}
                className="w-full py-2 rounded-xl text-xs text-slate-400 hover:text-white cursor-pointer"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
            {/* Host Leave vs End Meeting for Everyone Modal */}
      {showLeaveModal && (
        <div className="fixed inset-0 z-[110] bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-[#292a2d] border border-slate-700 rounded-2xl p-5 max-w-sm w-full text-white shadow-2xl">
            <h3 className="text-base font-semibold mb-1.5">Leave or end the call?</h3>
            <p className="text-xs text-slate-300 mb-5">
              You can just leave the call or end the meeting for all participants.
            </p>
            <div className="flex flex-col gap-2">
              <button
                onClick={() => {
                  setShowLeaveModal(false);
                  sessionStorage.removeItem('ff_meet_session');
                  socketRef.current?.emit('meet.leave', { roomId });
                  onExit();
                }}
                className="w-full py-2.5 rounded-xl bg-[#3c4043] hover:bg-[#4a4e52] text-xs font-semibold cursor-pointer"
              >
                Just leave the call
              </button>
              <button
                onClick={() => {
                  setShowLeaveModal(false);
                  sessionStorage.removeItem('ff_meet_session');
                  socketRef.current?.emit('meet.end_all', { roomId });
                  onExit();
                }}
                className="w-full py-2.5 rounded-xl bg-[#ea4335] hover:bg-[#d93025] text-xs font-semibold cursor-pointer"
              >
                End meeting for everyone
              </button>
              <button
                onClick={() => setShowLeaveModal(false)}
                className="w-full py-2 rounded-xl text-xs text-slate-400 hover:text-white cursor-pointer"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
          <div className="flex-1 overflow-y-auto p-3 space-y-2">
            {/* Local User */}
            <div className="flex items-center justify-between p-2.5 rounded-xl bg-[#3c4043]/60">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-8 h-8 rounded-full bg-indigo-600 flex items-center justify-center text-xs font-bold flex-shrink-0">
                  {(displayName || 'Y')[0].toUpperCase()}
                  {/* Host Leave vs End Meeting for Everyone Modal */}
      {showLeaveModal && (
        <div className="fixed inset-0 z-[110] bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-[#292a2d] border border-slate-700 rounded-2xl p-5 max-w-sm w-full text-white shadow-2xl">
            <h3 className="text-base font-semibold mb-1.5">Leave or end the call?</h3>
            <p className="text-xs text-slate-300 mb-5">
              You can just leave the call or end the meeting for all participants.
            </p>
            <div className="flex flex-col gap-2">
              <button
                onClick={() => {
                  setShowLeaveModal(false);
                  sessionStorage.removeItem('ff_meet_session');
                  socketRef.current?.emit('meet.leave', { roomId });
                  onExit();
                }}
                className="w-full py-2.5 rounded-xl bg-[#3c4043] hover:bg-[#4a4e52] text-xs font-semibold cursor-pointer"
              >
                Just leave the call
              </button>
              <button
                onClick={() => {
                  setShowLeaveModal(false);
                  sessionStorage.removeItem('ff_meet_session');
                  socketRef.current?.emit('meet.end_all', { roomId });
                  onExit();
                }}
                className="w-full py-2.5 rounded-xl bg-[#ea4335] hover:bg-[#d93025] text-xs font-semibold cursor-pointer"
              >
                End meeting for everyone
              </button>
              <button
                onClick={() => setShowLeaveModal(false)}
                className="w-full py-2 rounded-xl text-xs text-slate-400 hover:text-white cursor-pointer"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-white truncate">
                    {displayName} (You)
                    {/* Host Leave vs End Meeting for Everyone Modal */}
      {showLeaveModal && (
        <div className="fixed inset-0 z-[110] bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-[#292a2d] border border-slate-700 rounded-2xl p-5 max-w-sm w-full text-white shadow-2xl">
            <h3 className="text-base font-semibold mb-1.5">Leave or end the call?</h3>
            <p className="text-xs text-slate-300 mb-5">
              You can just leave the call or end the meeting for all participants.
            </p>
            <div className="flex flex-col gap-2">
              <button
                onClick={() => {
                  setShowLeaveModal(false);
                  sessionStorage.removeItem('ff_meet_session');
                  socketRef.current?.emit('meet.leave', { roomId });
                  onExit();
                }}
                className="w-full py-2.5 rounded-xl bg-[#3c4043] hover:bg-[#4a4e52] text-xs font-semibold cursor-pointer"
              >
                Just leave the call
              </button>
              <button
                onClick={() => {
                  setShowLeaveModal(false);
                  sessionStorage.removeItem('ff_meet_session');
                  socketRef.current?.emit('meet.end_all', { roomId });
                  onExit();
                }}
                className="w-full py-2.5 rounded-xl bg-[#ea4335] hover:bg-[#d93025] text-xs font-semibold cursor-pointer"
              >
                End meeting for everyone
              </button>
              <button
                onClick={() => setShowLeaveModal(false)}
                className="w-full py-2 rounded-xl text-xs text-slate-400 hover:text-white cursor-pointer"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
                  {(isHost || savedSession?.isHost) && (
                    <div className="text-[10px] text-emerald-400 font-medium">Meeting host</div>
                  )}
                  {/* Host Leave vs End Meeting for Everyone Modal */}
      {showLeaveModal && (
        <div className="fixed inset-0 z-[110] bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-[#292a2d] border border-slate-700 rounded-2xl p-5 max-w-sm w-full text-white shadow-2xl">
            <h3 className="text-base font-semibold mb-1.5">Leave or end the call?</h3>
            <p className="text-xs text-slate-300 mb-5">
              You can just leave the call or end the meeting for all participants.
            </p>
            <div className="flex flex-col gap-2">
              <button
                onClick={() => {
                  setShowLeaveModal(false);
                  sessionStorage.removeItem('ff_meet_session');
                  socketRef.current?.emit('meet.leave', { roomId });
                  onExit();
                }}
                className="w-full py-2.5 rounded-xl bg-[#3c4043] hover:bg-[#4a4e52] text-xs font-semibold cursor-pointer"
              >
                Just leave the call
              </button>
              <button
                onClick={() => {
                  setShowLeaveModal(false);
                  sessionStorage.removeItem('ff_meet_session');
                  socketRef.current?.emit('meet.end_all', { roomId });
                  onExit();
                }}
                className="w-full py-2.5 rounded-xl bg-[#ea4335] hover:bg-[#d93025] text-xs font-semibold cursor-pointer"
              >
                End meeting for everyone
              </button>
              <button
                onClick={() => setShowLeaveModal(false)}
                className="w-full py-2 rounded-xl text-xs text-slate-400 hover:text-white cursor-pointer"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
                {/* Host Leave vs End Meeting for Everyone Modal */}
      {showLeaveModal && (
        <div className="fixed inset-0 z-[110] bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-[#292a2d] border border-slate-700 rounded-2xl p-5 max-w-sm w-full text-white shadow-2xl">
            <h3 className="text-base font-semibold mb-1.5">Leave or end the call?</h3>
            <p className="text-xs text-slate-300 mb-5">
              You can just leave the call or end the meeting for all participants.
            </p>
            <div className="flex flex-col gap-2">
              <button
                onClick={() => {
                  setShowLeaveModal(false);
                  sessionStorage.removeItem('ff_meet_session');
                  socketRef.current?.emit('meet.leave', { roomId });
                  onExit();
                }}
                className="w-full py-2.5 rounded-xl bg-[#3c4043] hover:bg-[#4a4e52] text-xs font-semibold cursor-pointer"
              >
                Just leave the call
              </button>
              <button
                onClick={() => {
                  setShowLeaveModal(false);
                  sessionStorage.removeItem('ff_meet_session');
                  socketRef.current?.emit('meet.end_all', { roomId });
                  onExit();
                }}
                className="w-full py-2.5 rounded-xl bg-[#ea4335] hover:bg-[#d93025] text-xs font-semibold cursor-pointer"
              >
                End meeting for everyone
              </button>
              <button
                onClick={() => setShowLeaveModal(false)}
                className="w-full py-2 rounded-xl text-xs text-slate-400 hover:text-white cursor-pointer"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
              <div className="flex items-center gap-1.5 flex-shrink-0">
                {handRaised && <Hand className="w-3.5 h-3.5 text-amber-400" />}
                {micOn ? <Mic className="w-3.5 h-3.5 text-slate-300" /> : <MicOff className="w-3.5 h-3.5 text-rose-400" />}
                {/* Host Leave vs End Meeting for Everyone Modal */}
      {showLeaveModal && (
        <div className="fixed inset-0 z-[110] bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-[#292a2d] border border-slate-700 rounded-2xl p-5 max-w-sm w-full text-white shadow-2xl">
            <h3 className="text-base font-semibold mb-1.5">Leave or end the call?</h3>
            <p className="text-xs text-slate-300 mb-5">
              You can just leave the call or end the meeting for all participants.
            </p>
            <div className="flex flex-col gap-2">
              <button
                onClick={() => {
                  setShowLeaveModal(false);
                  sessionStorage.removeItem('ff_meet_session');
                  socketRef.current?.emit('meet.leave', { roomId });
                  onExit();
                }}
                className="w-full py-2.5 rounded-xl bg-[#3c4043] hover:bg-[#4a4e52] text-xs font-semibold cursor-pointer"
              >
                Just leave the call
              </button>
              <button
                onClick={() => {
                  setShowLeaveModal(false);
                  sessionStorage.removeItem('ff_meet_session');
                  socketRef.current?.emit('meet.end_all', { roomId });
                  onExit();
                }}
                className="w-full py-2.5 rounded-xl bg-[#ea4335] hover:bg-[#d93025] text-xs font-semibold cursor-pointer"
              >
                End meeting for everyone
              </button>
              <button
                onClick={() => setShowLeaveModal(false)}
                className="w-full py-2 rounded-xl text-xs text-slate-400 hover:text-white cursor-pointer"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
              {/* Host Leave vs End Meeting for Everyone Modal */}
      {showLeaveModal && (
        <div className="fixed inset-0 z-[110] bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-[#292a2d] border border-slate-700 rounded-2xl p-5 max-w-sm w-full text-white shadow-2xl">
            <h3 className="text-base font-semibold mb-1.5">Leave or end the call?</h3>
            <p className="text-xs text-slate-300 mb-5">
              You can just leave the call or end the meeting for all participants.
            </p>
            <div className="flex flex-col gap-2">
              <button
                onClick={() => {
                  setShowLeaveModal(false);
                  sessionStorage.removeItem('ff_meet_session');
                  socketRef.current?.emit('meet.leave', { roomId });
                  onExit();
                }}
                className="w-full py-2.5 rounded-xl bg-[#3c4043] hover:bg-[#4a4e52] text-xs font-semibold cursor-pointer"
              >
                Just leave the call
              </button>
              <button
                onClick={() => {
                  setShowLeaveModal(false);
                  sessionStorage.removeItem('ff_meet_session');
                  socketRef.current?.emit('meet.end_all', { roomId });
                  onExit();
                }}
                className="w-full py-2.5 rounded-xl bg-[#ea4335] hover:bg-[#d93025] text-xs font-semibold cursor-pointer"
              >
                End meeting for everyone
              </button>
              <button
                onClick={() => setShowLeaveModal(false)}
                className="w-full py-2 rounded-xl text-xs text-slate-400 hover:text-white cursor-pointer"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}
    </div>

            {/* Remote Participants */}
            {remoteList.map((peer) => (
              <div key={peer.identity} className="flex items-center justify-between p-2.5 rounded-xl hover:bg-[#3c4043]/40">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-8 h-8 rounded-full bg-emerald-600 flex items-center justify-center text-xs font-bold flex-shrink-0">
                    {(peer.name || 'G')[0].toUpperCase()}
                    {/* Host Leave vs End Meeting for Everyone Modal */}
      {showLeaveModal && (
        <div className="fixed inset-0 z-[110] bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-[#292a2d] border border-slate-700 rounded-2xl p-5 max-w-sm w-full text-white shadow-2xl">
            <h3 className="text-base font-semibold mb-1.5">Leave or end the call?</h3>
            <p className="text-xs text-slate-300 mb-5">
              You can just leave the call or end the meeting for all participants.
            </p>
            <div className="flex flex-col gap-2">
              <button
                onClick={() => {
                  setShowLeaveModal(false);
                  sessionStorage.removeItem('ff_meet_session');
                  socketRef.current?.emit('meet.leave', { roomId });
                  onExit();
                }}
                className="w-full py-2.5 rounded-xl bg-[#3c4043] hover:bg-[#4a4e52] text-xs font-semibold cursor-pointer"
              >
                Just leave the call
              </button>
              <button
                onClick={() => {
                  setShowLeaveModal(false);
                  sessionStorage.removeItem('ff_meet_session');
                  socketRef.current?.emit('meet.end_all', { roomId });
                  onExit();
                }}
                className="w-full py-2.5 rounded-xl bg-[#ea4335] hover:bg-[#d93025] text-xs font-semibold cursor-pointer"
              >
                End meeting for everyone
              </button>
              <button
                onClick={() => setShowLeaveModal(false)}
                className="w-full py-2 rounded-xl text-xs text-slate-400 hover:text-white cursor-pointer"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
                  <div className="text-xs font-medium text-white truncate">{peer.name}</div>
                  {/* Host Leave vs End Meeting for Everyone Modal */}
      {showLeaveModal && (
        <div className="fixed inset-0 z-[110] bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-[#292a2d] border border-slate-700 rounded-2xl p-5 max-w-sm w-full text-white shadow-2xl">
            <h3 className="text-base font-semibold mb-1.5">Leave or end the call?</h3>
            <p className="text-xs text-slate-300 mb-5">
              You can just leave the call or end the meeting for all participants.
            </p>
            <div className="flex flex-col gap-2">
              <button
                onClick={() => {
                  setShowLeaveModal(false);
                  sessionStorage.removeItem('ff_meet_session');
                  socketRef.current?.emit('meet.leave', { roomId });
                  onExit();
                }}
                className="w-full py-2.5 rounded-xl bg-[#3c4043] hover:bg-[#4a4e52] text-xs font-semibold cursor-pointer"
              >
                Just leave the call
              </button>
              <button
                onClick={() => {
                  setShowLeaveModal(false);
                  sessionStorage.removeItem('ff_meet_session');
                  socketRef.current?.emit('meet.end_all', { roomId });
                  onExit();
                }}
                className="w-full py-2.5 rounded-xl bg-[#ea4335] hover:bg-[#d93025] text-xs font-semibold cursor-pointer"
              >
                End meeting for everyone
              </button>
              <button
                onClick={() => setShowLeaveModal(false)}
                className="w-full py-2 rounded-xl text-xs text-slate-400 hover:text-white cursor-pointer"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
                <div className="flex items-center gap-1.5 flex-shrink-0">
                  {raisedHands[peer.identity] && <Hand className="w-3.5 h-3.5 text-amber-400" />}
                  {!peer.videoTrack && <VideoOff className="w-3.5 h-3.5 text-slate-400" />}
                  {(isHost || savedSession?.isHost) && (
                    <>
                      <button
                        onClick={() => handleMuteParticipant(peer.identity)}
                        title="Mute participant"
                        className="p-1 rounded-full hover:bg-amber-500/20 text-slate-300 hover:text-amber-400 cursor-pointer"
                      >
                        <MicOff className="w-3.5 h-3.5" />
                      </button>
                      <button
                        onClick={() => handleBlockUser(peer.identity)}
                        title="Remove & block from meeting"
                        className="p-1 rounded-full hover:bg-rose-600 text-slate-300 hover:text-white cursor-pointer"
                      >
                        <UserX className="w-3.5 h-3.5" />
                      </button>
                    </>
                  )}
                  {/* Host Leave vs End Meeting for Everyone Modal */}
      {showLeaveModal && (
        <div className="fixed inset-0 z-[110] bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-[#292a2d] border border-slate-700 rounded-2xl p-5 max-w-sm w-full text-white shadow-2xl">
            <h3 className="text-base font-semibold mb-1.5">Leave or end the call?</h3>
            <p className="text-xs text-slate-300 mb-5">
              You can just leave the call or end the meeting for all participants.
            </p>
            <div className="flex flex-col gap-2">
              <button
                onClick={() => {
                  setShowLeaveModal(false);
                  sessionStorage.removeItem('ff_meet_session');
                  socketRef.current?.emit('meet.leave', { roomId });
                  onExit();
                }}
                className="w-full py-2.5 rounded-xl bg-[#3c4043] hover:bg-[#4a4e52] text-xs font-semibold cursor-pointer"
              >
                Just leave the call
              </button>
              <button
                onClick={() => {
                  setShowLeaveModal(false);
                  sessionStorage.removeItem('ff_meet_session');
                  socketRef.current?.emit('meet.end_all', { roomId });
                  onExit();
                }}
                className="w-full py-2.5 rounded-xl bg-[#ea4335] hover:bg-[#d93025] text-xs font-semibold cursor-pointer"
              >
                End meeting for everyone
              </button>
              <button
                onClick={() => setShowLeaveModal(false)}
                className="w-full py-2 rounded-xl text-xs text-slate-400 hover:text-white cursor-pointer"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
                {/* Host Leave vs End Meeting for Everyone Modal */}
      {showLeaveModal && (
        <div className="fixed inset-0 z-[110] bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-[#292a2d] border border-slate-700 rounded-2xl p-5 max-w-sm w-full text-white shadow-2xl">
            <h3 className="text-base font-semibold mb-1.5">Leave or end the call?</h3>
            <p className="text-xs text-slate-300 mb-5">
              You can just leave the call or end the meeting for all participants.
            </p>
            <div className="flex flex-col gap-2">
              <button
                onClick={() => {
                  setShowLeaveModal(false);
                  sessionStorage.removeItem('ff_meet_session');
                  socketRef.current?.emit('meet.leave', { roomId });
                  onExit();
                }}
                className="w-full py-2.5 rounded-xl bg-[#3c4043] hover:bg-[#4a4e52] text-xs font-semibold cursor-pointer"
              >
                Just leave the call
              </button>
              <button
                onClick={() => {
                  setShowLeaveModal(false);
                  sessionStorage.removeItem('ff_meet_session');
                  socketRef.current?.emit('meet.end_all', { roomId });
                  onExit();
                }}
                className="w-full py-2.5 rounded-xl bg-[#ea4335] hover:bg-[#d93025] text-xs font-semibold cursor-pointer"
              >
                End meeting for everyone
              </button>
              <button
                onClick={() => setShowLeaveModal(false)}
                className="w-full py-2 rounded-xl text-xs text-slate-400 hover:text-white cursor-pointer"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
            ))}
            {/* Host Leave vs End Meeting for Everyone Modal */}
      {showLeaveModal && (
        <div className="fixed inset-0 z-[110] bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-[#292a2d] border border-slate-700 rounded-2xl p-5 max-w-sm w-full text-white shadow-2xl">
            <h3 className="text-base font-semibold mb-1.5">Leave or end the call?</h3>
            <p className="text-xs text-slate-300 mb-5">
              You can just leave the call or end the meeting for all participants.
            </p>
            <div className="flex flex-col gap-2">
              <button
                onClick={() => {
                  setShowLeaveModal(false);
                  sessionStorage.removeItem('ff_meet_session');
                  socketRef.current?.emit('meet.leave', { roomId });
                  onExit();
                }}
                className="w-full py-2.5 rounded-xl bg-[#3c4043] hover:bg-[#4a4e52] text-xs font-semibold cursor-pointer"
              >
                Just leave the call
              </button>
              <button
                onClick={() => {
                  setShowLeaveModal(false);
                  sessionStorage.removeItem('ff_meet_session');
                  socketRef.current?.emit('meet.end_all', { roomId });
                  onExit();
                }}
                className="w-full py-2.5 rounded-xl bg-[#ea4335] hover:bg-[#d93025] text-xs font-semibold cursor-pointer"
              >
                End meeting for everyone
              </button>
              <button
                onClick={() => setShowLeaveModal(false)}
                className="w-full py-2 rounded-xl text-xs text-slate-400 hover:text-white cursor-pointer"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
        </aside>
      )}

      {/* Google Meet In-Call Chat Drawer */}
      {chatOpen && (
        <aside className="fixed inset-y-0 right-0 z-[95] w-full sm:w-80 bg-[#292a2d] border-l border-slate-700/80 flex flex-col shadow-2xl">
          <div className="h-14 px-4 border-b border-slate-700/80 flex items-center justify-between">
            <span className="font-semibold text-sm">In-call messages</span>
            <button
              onClick={() => setChatOpen(false)}
              className="p-1.5 rounded-full hover:bg-white/10 text-slate-300 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
            {/* Host Leave vs End Meeting for Everyone Modal */}
      {showLeaveModal && (
        <div className="fixed inset-0 z-[110] bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-[#292a2d] border border-slate-700 rounded-2xl p-5 max-w-sm w-full text-white shadow-2xl">
            <h3 className="text-base font-semibold mb-1.5">Leave or end the call?</h3>
            <p className="text-xs text-slate-300 mb-5">
              You can just leave the call or end the meeting for all participants.
            </p>
            <div className="flex flex-col gap-2">
              <button
                onClick={() => {
                  setShowLeaveModal(false);
                  sessionStorage.removeItem('ff_meet_session');
                  socketRef.current?.emit('meet.leave', { roomId });
                  onExit();
                }}
                className="w-full py-2.5 rounded-xl bg-[#3c4043] hover:bg-[#4a4e52] text-xs font-semibold cursor-pointer"
              >
                Just leave the call
              </button>
              <button
                onClick={() => {
                  setShowLeaveModal(false);
                  sessionStorage.removeItem('ff_meet_session');
                  socketRef.current?.emit('meet.end_all', { roomId });
                  onExit();
                }}
                className="w-full py-2.5 rounded-xl bg-[#ea4335] hover:bg-[#d93025] text-xs font-semibold cursor-pointer"
              >
                End meeting for everyone
              </button>
              <button
                onClick={() => setShowLeaveModal(false)}
                className="w-full py-2 rounded-xl text-xs text-slate-400 hover:text-white cursor-pointer"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
          <div className="flex-1 overflow-y-auto p-4 space-y-3">
            {chatMessages.length === 0 ? (
              <p className="text-xs text-slate-400 text-center mt-8">
                Messages can only be seen by people in the call and are deleted when the call ends.
              </p>
            ) : (
              chatMessages.map((m) => (
                <div key={m.id} className="text-xs space-y-0.5">
                  <div className="flex items-baseline gap-2">
                    <span className="font-semibold text-white">{m.sender}</span>
                    <span className="text-[10px] text-slate-400">{m.time}</span>
                    {/* Host Leave vs End Meeting for Everyone Modal */}
      {showLeaveModal && (
        <div className="fixed inset-0 z-[110] bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-[#292a2d] border border-slate-700 rounded-2xl p-5 max-w-sm w-full text-white shadow-2xl">
            <h3 className="text-base font-semibold mb-1.5">Leave or end the call?</h3>
            <p className="text-xs text-slate-300 mb-5">
              You can just leave the call or end the meeting for all participants.
            </p>
            <div className="flex flex-col gap-2">
              <button
                onClick={() => {
                  setShowLeaveModal(false);
                  sessionStorage.removeItem('ff_meet_session');
                  socketRef.current?.emit('meet.leave', { roomId });
                  onExit();
                }}
                className="w-full py-2.5 rounded-xl bg-[#3c4043] hover:bg-[#4a4e52] text-xs font-semibold cursor-pointer"
              >
                Just leave the call
              </button>
              <button
                onClick={() => {
                  setShowLeaveModal(false);
                  sessionStorage.removeItem('ff_meet_session');
                  socketRef.current?.emit('meet.end_all', { roomId });
                  onExit();
                }}
                className="w-full py-2.5 rounded-xl bg-[#ea4335] hover:bg-[#d93025] text-xs font-semibold cursor-pointer"
              >
                End meeting for everyone
              </button>
              <button
                onClick={() => setShowLeaveModal(false)}
                className="w-full py-2 rounded-xl text-xs text-slate-400 hover:text-white cursor-pointer"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
                  <p className="text-slate-200 break-words">{m.text}</p>
                  {/* Host Leave vs End Meeting for Everyone Modal */}
      {showLeaveModal && (
        <div className="fixed inset-0 z-[110] bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-[#292a2d] border border-slate-700 rounded-2xl p-5 max-w-sm w-full text-white shadow-2xl">
            <h3 className="text-base font-semibold mb-1.5">Leave or end the call?</h3>
            <p className="text-xs text-slate-300 mb-5">
              You can just leave the call or end the meeting for all participants.
            </p>
            <div className="flex flex-col gap-2">
              <button
                onClick={() => {
                  setShowLeaveModal(false);
                  sessionStorage.removeItem('ff_meet_session');
                  socketRef.current?.emit('meet.leave', { roomId });
                  onExit();
                }}
                className="w-full py-2.5 rounded-xl bg-[#3c4043] hover:bg-[#4a4e52] text-xs font-semibold cursor-pointer"
              >
                Just leave the call
              </button>
              <button
                onClick={() => {
                  setShowLeaveModal(false);
                  sessionStorage.removeItem('ff_meet_session');
                  socketRef.current?.emit('meet.end_all', { roomId });
                  onExit();
                }}
                className="w-full py-2.5 rounded-xl bg-[#ea4335] hover:bg-[#d93025] text-xs font-semibold cursor-pointer"
              >
                End meeting for everyone
              </button>
              <button
                onClick={() => setShowLeaveModal(false)}
                className="w-full py-2 rounded-xl text-xs text-slate-400 hover:text-white cursor-pointer"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
              ))
            )}
            {/* Host Leave vs End Meeting for Everyone Modal */}
      {showLeaveModal && (
        <div className="fixed inset-0 z-[110] bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-[#292a2d] border border-slate-700 rounded-2xl p-5 max-w-sm w-full text-white shadow-2xl">
            <h3 className="text-base font-semibold mb-1.5">Leave or end the call?</h3>
            <p className="text-xs text-slate-300 mb-5">
              You can just leave the call or end the meeting for all participants.
            </p>
            <div className="flex flex-col gap-2">
              <button
                onClick={() => {
                  setShowLeaveModal(false);
                  sessionStorage.removeItem('ff_meet_session');
                  socketRef.current?.emit('meet.leave', { roomId });
                  onExit();
                }}
                className="w-full py-2.5 rounded-xl bg-[#3c4043] hover:bg-[#4a4e52] text-xs font-semibold cursor-pointer"
              >
                Just leave the call
              </button>
              <button
                onClick={() => {
                  setShowLeaveModal(false);
                  sessionStorage.removeItem('ff_meet_session');
                  socketRef.current?.emit('meet.end_all', { roomId });
                  onExit();
                }}
                className="w-full py-2.5 rounded-xl bg-[#ea4335] hover:bg-[#d93025] text-xs font-semibold cursor-pointer"
              >
                End meeting for everyone
              </button>
              <button
                onClick={() => setShowLeaveModal(false)}
                className="w-full py-2 rounded-xl text-xs text-slate-400 hover:text-white cursor-pointer"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
          <form onSubmit={sendChatMessage} className="p-3 border-t border-slate-700/80 flex items-center gap-2">
            <input
              type="text"
              value={chatInput}
              onChange={(e) => setChatInput(e.target.value)}
              placeholder="Send a message to everyone"
              className="flex-1 bg-[#3c4043] text-white text-xs px-3.5 py-2.5 rounded-full outline-none placeholder:text-slate-400"
            />
            <button
              type="submit"
              className="p-2.5 rounded-full bg-[#8ab4f8] text-[#202124] hover:opacity-90 cursor-pointer"
              title="Send"
            >
              <Send className="w-4 h-4" />
            </button>
          </form>
        </aside>
      )}
      {/* Host Leave vs End Meeting for Everyone Modal */}
      {showLeaveModal && (
        <div className="fixed inset-0 z-[110] bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-[#292a2d] border border-slate-700 rounded-2xl p-5 max-w-sm w-full text-white shadow-2xl">
            <h3 className="text-base font-semibold mb-1.5">Leave or end the call?</h3>
            <p className="text-xs text-slate-300 mb-5">
              You can just leave the call or end the meeting for all participants.
            </p>
            <div className="flex flex-col gap-2">
              <button
                onClick={() => {
                  setShowLeaveModal(false);
                  sessionStorage.removeItem('ff_meet_session');
                  socketRef.current?.emit('meet.leave', { roomId });
                  onExit();
                }}
                className="w-full py-2.5 rounded-xl bg-[#3c4043] hover:bg-[#4a4e52] text-xs font-semibold cursor-pointer"
              >
                Just leave the call
              </button>
              <button
                onClick={() => {
                  setShowLeaveModal(false);
                  sessionStorage.removeItem('ff_meet_session');
                  socketRef.current?.emit('meet.end_all', { roomId });
                  onExit();
                }}
                className="w-full py-2.5 rounded-xl bg-[#ea4335] hover:bg-[#d93025] text-xs font-semibold cursor-pointer"
              >
                End meeting for everyone
              </button>
              <button
                onClick={() => setShowLeaveModal(false)}
                className="w-full py-2 rounded-xl text-xs text-slate-400 hover:text-white cursor-pointer"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
