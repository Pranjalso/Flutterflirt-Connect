import React, { useEffect, useRef, useState } from 'react';
import { Socket } from 'socket.io-client';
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
  Maximize2,
  Minimize2,
  Smile,
  Headphones,
  Hand,
  MessageSquare,
  Send,
  X,
  UserX,
  Users,
  Pin,
  PinOff,
} from 'lucide-react';
import { apiRequest } from '../api';
import { Channel, User } from '../types';

interface HuddleWidgetProps {
  channel: Channel;
  currentUser: User | null;
  members?: User[];
  socket: Socket | null;
  defaultExpanded?: boolean;
  onLeave: () => void;
}

interface RemotePeerState {
  userId: string;
  name: string;
  videoTrack: RemoteVideoTrack | null;
  audioTrack: RemoteAudioTrack | null;
  isScreenShare: boolean;
}

export const HuddleWidget: React.FC<HuddleWidgetProps> = ({
  channel,
  currentUser,
  members = [],
  socket,
  defaultExpanded = false,
  onLeave,
}) => {
  const [expanded, setExpanded] = useState(defaultExpanded);
  const [micOn, setMicOn] = useState(true);
  const [camOn, setCamOn] = useState(false);
  const [screenOn, setScreenOn] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [floatingReactions, setFloatingReactions] = useState<Array<{ id: number; emoji: string }>>([]);
  const [showReactions, setShowReactions] = useState(false);
  const [handRaised, setHandRaised] = useState(false);
  const [raisedHands, setRaisedHands] = useState<Record<string, boolean>>({});
  const [chatOpen, setChatOpen] = useState(false);
  const [peopleOpen, setPeopleOpen] = useState(false);
  const [pinnedId, setPinnedId] = useState<string | null>(null);
  const [activeSpeakers, setActiveSpeakers] = useState<Record<string, boolean>>({});
  const [unreadChat, setUnreadChat] = useState(0);
  const [chatInput, setChatInput] = useState('');
  const [chatMessages, setChatMessages] = useState<
    Array<{ id: string; sender: string; text: string; time: string }>
  >([]);
  const [remotePeers, setRemotePeers] = useState<RemotePeerState[]>([]);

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

  const roomRef = useRef<Room | null>(null);
  const localVideoRef = useRef<HTMLVideoElement>(null);
  const screenVideoRef = useRef<HTMLVideoElement>(null);
  const huddleContainerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const t = setInterval(() => setSeconds((s) => s + 1), 1000);
    return () => clearInterval(t);
  }, []);

  useEffect(() => {
    if (!socket) return;
    const onReaction = (p: { channel_id?: string; emoji?: string }) => {
      if (p.channel_id !== channel.id || !p.emoji) return;
      const id = Date.now() + Math.random();
      setFloatingReactions((prev) => [...prev, { id, emoji: p.emoji! }]);
      setTimeout(() => {
        setFloatingReactions((prev) => prev.filter((r) => r.id !== id));
      }, 2500);
    };
    socket.on('huddle.reaction', onReaction);
    return () => {
      socket.off('huddle.reaction', onReaction);
    };
  }, [socket, channel.id]);

  // Connect to LiveKit SFU room
  useEffect(() => {
    let cancelled = false;
    const room = new Room({ adaptiveStream: true, dynacast: true });
    roomRef.current = room;

    const syncParticipants = () => {
      const list: RemotePeerState[] = [];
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
          userId: p.identity,
          name: p.name || members.find((m) => m.id === p.identity)?.full_name || 'Member',
          videoTrack,
          audioTrack,
          isScreenShare,
        });
      });
      setRemotePeers(list);
    };

    room.on(RoomEvent.ParticipantConnected, syncParticipants);
    room.on(RoomEvent.ParticipantDisconnected, syncParticipants);
    room.on(RoomEvent.TrackSubscribed, syncParticipants);
    room.on(RoomEvent.TrackUnsubscribed, syncParticipants);
    room.on(RoomEvent.TrackPublished, syncParticipants);
    room.on(RoomEvent.TrackUnpublished, syncParticipants);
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
          setFloatingReactions((prev) => [...prev, { id, emoji: msg.emoji }]);
          setTimeout(() => {
            setFloatingReactions((prev) => prev.filter((r) => r.id !== id));
          }, 2500);
        } else if (msg.type === 'hand' && participant?.identity) {
          if (msg.raised) playChime(587);
          setRaisedHands((prev) => ({ ...prev, [participant.identity]: !!msg.raised }));
        } else if (msg.type === 'kick' && msg.targetId === currentUser?.id) {
          roomRef.current?.disconnect();
          onLeave();
        }
      } catch {
        // ignore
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
        const { token, url } = await apiRequest<{ token: string; url: string }>(
          `/channels/${channel.id}/huddle/token`,
          { method: 'POST' },
        );
        if (cancelled) return;
        await room.connect(url, token);
        if (cancelled) {
          room.disconnect();
          return;
        }
        syncParticipants();
        await room.localParticipant.setMicrophoneEnabled(true).catch(() => setMicOn(false));
      } catch (err) {
        console.error('LiveKit huddle connection error:', err);
      }
    })();

    return () => {
      cancelled = true;
      room.disconnect();
      roomRef.current = null;
    };
  }, [channel.id]);

  // Attach local camera / screen video preview
  useEffect(() => {
    const room = roomRef.current;
    if (!room) return;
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
  }, [camOn, screenOn, expanded]);

  const toggleMic = async () => {
    const room = roomRef.current;
    if (!room) return;
    const next = !micOn;
    setMicOn(next);
    await room.localParticipant.setMicrophoneEnabled(next).catch(() => setMicOn(!next));
  };

  const toggleCam = async () => {
    const room = roomRef.current;
    if (!room) return;
    const next = !camOn;
    setCamOn(next);
    await room.localParticipant.setCameraEnabled(next).catch(() => setCamOn(!next));
  };

  const toggleScreen = async () => {
    const room = roomRef.current;
    if (!room) return;
    const next = !screenOn;
    setScreenOn(next);
    await room.localParticipant.setScreenShareEnabled(next).catch(() => setScreenOn(!next));
  };

  const sendReaction = (emoji: string) => {
    playChime(780);
    const id = Date.now() + Math.random();
    setFloatingReactions((prev) => [...prev, { id, emoji }]);
    setTimeout(() => {
      setFloatingReactions((prev) => prev.filter((r) => r.id !== id));
    }, 2500);
    socket?.emit('huddle.reaction', { channel_id: channel.id, emoji });
    if (roomRef.current) {
      const data = new TextEncoder().encode(JSON.stringify({ type: 'reaction', emoji }));
      roomRef.current.localParticipant.publishData(data, { reliable: true }).catch(() => {});
    }
    setShowReactions(false);
  };

  const toggleHandRaise = () => {
    const next = !handRaised;
    setHandRaised(next);
    if (next) playChime(587);
    if (roomRef.current) {
      const data = new TextEncoder().encode(JSON.stringify({ type: 'hand', raised: next }));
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
      { id: `${Date.now()}-${Math.random()}`, sender: `${currentUser?.full_name || 'You'} (You)`, text, time },
    ]);
    setChatInput('');
    if (roomRef.current) {
      const data = new TextEncoder().encode(
        JSON.stringify({ type: 'chat', text, name: currentUser?.full_name || 'Member', time })
      );
      roomRef.current.localParticipant.publishData(data, { reliable: true }).catch(() => {});
    }
  };

  const formatTime = (s: number) => {
    const m = Math.floor(s / 60);
    const rem = s % 60;
    return `${String(m).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
  };

  const presenterPeer = remotePeers.find((p) => p.isScreenShare);
  const hasPresenter = screenOn || !!presenterPeer || !!pinnedId;
  const raisedCount = (handRaised ? 1 : 0) + Object.values(raisedHands).filter(Boolean).length;

  if (expanded) {
    return (
      <div className="fixed inset-0 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4 z-50">
        <div
          ref={huddleContainerRef}
          className={`bg-[#1E293B] text-white shadow-2xl overflow-hidden border border-slate-700 flex flex-col ${
            isFullscreen ? 'fixed inset-0 h-[100dvh] w-screen rounded-none' : 'rounded-2xl max-w-5xl w-full'
          }`}
        >
          {/* Header */}
          <div className="px-5 py-3.5 border-b border-slate-700/80 flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 animate-pulse" />
              <span className="font-bold text-sm">Huddle in #{channel.name || 'DM'}</span>
              <span className="text-xs text-slate-400 font-mono">{formatTime(seconds)}</span>
              <button
                onClick={() => {
                  setPeopleOpen((v) => !v);
                  setChatOpen(false);
                }}
                className={`px-2 py-0.5 rounded-full text-[11px] font-medium flex items-center gap-1 cursor-pointer transition-colors ${
                  peopleOpen ? 'bg-indigo-600 text-white' : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                }`}
                title="Show everyone"
              >
                <Users className="w-3 h-3" /> {1 + remotePeers.length} in meeting
              </button>
              {raisedCount > 0 && (
                <button
                  onClick={() => {
                    setPeopleOpen(true);
                    setChatOpen(false);
                  }}
                  className="px-2 py-0.5 rounded-full bg-amber-500 text-slate-950 text-[11px] font-semibold flex items-center gap-1 cursor-pointer shadow"
                  title="Raised hands"
                >
                  <Hand className="w-3 h-3" /> {raisedCount}
                </button>
              )}
            </div>
            <div className="flex items-center gap-1.5">
              <button
                onClick={(e) => {
                  const url = `${window.location.origin}/?huddle=${channel.id}`;
                  navigator.clipboard?.writeText(url);
                  const btn = e.currentTarget;
                  btn.textContent = 'Copied!';
                  setTimeout(() => { btn.textContent = 'Copy Link'; }, 2000);
                }}
                title="Copy huddle link"
                className="px-2.5 py-1 text-xs font-medium text-slate-300 hover:text-white bg-slate-800 hover:bg-slate-700 rounded-lg cursor-pointer"
              >
                Copy Link
              </button>
              <button
                onClick={() => {
                  const el = huddleContainerRef.current;
                  if (!el) return;
                  if (!document.fullscreenElement) {
                    el.requestFullscreen?.().then(() => setIsFullscreen(true)).catch(() => setIsFullscreen(true));
                  } else {
                    document.exitFullscreen?.().then(() => setIsFullscreen(false)).catch(() => setIsFullscreen(false));
                  }
                }}
                title={isFullscreen ? 'Exit Full Screen' : 'Full Screen'}
                className="px-2.5 py-1 text-xs font-medium text-slate-300 hover:text-white bg-slate-800 hover:bg-slate-700 rounded-lg cursor-pointer"
              >
                {isFullscreen ? 'Exit Full' : 'Full Screen'}
              </button>
              <button
                onClick={() => {
                  if (document.fullscreenElement) {
                    document.exitFullscreen?.().catch(() => {});
                  }
                  setIsFullscreen(false);
                  setExpanded(false);
                }}
                title="Minimize Huddle"
                className="p-1.5 text-slate-400 hover:text-white rounded-lg hover:bg-slate-700/60 cursor-pointer"
              >
                <Minimize2 className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Video / Screen Stage (Google Meet Grid) */}
          <div
            className={`relative overflow-y-auto bg-[#0F172A] p-2.5 sm:p-4 grid gap-2.5 sm:gap-4 items-stretch justify-items-stretch ${
              isFullscreen ? 'flex-1 min-h-0' : 'min-h-[24rem] max-h-[75vh]'
            } ${
              hasPresenter
                ? 'grid-cols-1 lg:grid-cols-4'
                : remotePeers.length > 0
                ? 'grid-cols-2'
                : 'grid-cols-1'
            }`}
          >
            {/* Floating Reactions */}
            <div className="absolute top-4 right-6 flex gap-2 pointer-events-none z-10">
              {floatingReactions.map((r) => (
                <span key={r.id} className="text-2xl animate-bounce">
                  {r.emoji}
                </span>
              ))}
            </div>

            {/* Local User Tile */}
            <div
              className={`w-full rounded-2xl bg-slate-900/90 border border-slate-700/70 flex flex-col items-center justify-center overflow-hidden relative ${
                screenOn || pinnedId === 'local'
                  ? 'h-full min-h-[220px] lg:col-span-3 lg:order-first bg-black'
                  : hasPresenter
                  ? 'aspect-video self-center max-h-48'
                  : 'h-full min-h-[220px]'
              }`}
            >
              {screenOn ? (
                <video ref={screenVideoRef} autoPlay playsInline muted className="h-full w-full object-contain rounded-xl" />
              ) : camOn ? (
                <video ref={localVideoRef} autoPlay playsInline muted className="h-full w-full object-cover rounded-xl" />
              ) : (
                <div className="flex flex-col items-center gap-3">
                  <div className="w-20 h-20 rounded-2xl bg-gradient-to-br from-indigo-500 to-purple-600 text-white font-bold text-2xl flex items-center justify-center shadow-lg ring-4 ring-emerald-500/30">
                    {currentUser?.full_name.charAt(0).toUpperCase()}
                  </div>
                  <div className="text-sm font-semibold">{currentUser?.full_name} (You)</div>
                  <div className={`text-xs ${micOn ? 'text-emerald-400' : 'text-slate-400'}`}>
                    {micOn ? 'Microphone active' : 'Microphone muted'}
                  </div>
                </div>
              )}
              <div className="absolute bottom-3 left-3 px-2.5 py-1 rounded-lg bg-black/60 text-xs font-medium text-white flex items-center gap-1.5">
                {micOn ? <Mic className="w-3.5 h-3.5 text-emerald-400" /> : <MicOff className="w-3.5 h-3.5 text-rose-400" />}
                {!camOn && !screenOn && <VideoOff className="w-3.5 h-3.5 text-rose-400" />}
                <span>{currentUser?.full_name} (You)</span>
              </div>
              <button
                onClick={() => setPinnedId((p) => (p === 'local' ? null : 'local'))}
                title={pinnedId === 'local' ? 'Unpin' : 'Pin to screen'}
                className="absolute top-3 right-3 p-2 rounded-full bg-black/60 hover:bg-indigo-500 text-white cursor-pointer transition-colors"
              >
                {pinnedId === 'local' ? <PinOff className="w-4 h-4" /> : <Pin className="w-4 h-4" />}
              </button>
              {handRaised && (
                <div className="absolute top-3 left-3 px-2.5 py-1 bg-amber-500 text-slate-950 rounded-full text-xs font-semibold flex items-center gap-1 shadow-lg">
                  <Hand className="w-3.5 h-3.5" /> Hand raised
                </div>
              )}
            </div>

            {/* Remote Participants */}
            {remotePeers.map((peer) => (
              <div
                key={peer.userId}
                className={`w-full rounded-2xl bg-slate-900/90 border border-slate-700/70 flex flex-col items-center justify-center overflow-hidden relative ${
                  peer.isScreenShare || pinnedId === peer.userId
                    ? 'h-full min-h-[220px] lg:col-span-3 lg:order-first bg-black'
                    : hasPresenter
                    ? 'aspect-video self-center max-h-48'
                    : 'h-full min-h-[220px]'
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
                    className={`h-full w-full rounded-xl ${
                      peer.isScreenShare ? 'object-contain bg-black' : 'object-cover'
                    }`}
                  />
                ) : (
                  <div className="flex flex-col items-center gap-3">
                    <div className="w-20 h-20 rounded-2xl bg-gradient-to-br from-emerald-500 to-teal-600 text-white font-bold text-2xl flex items-center justify-center shadow-lg ring-4 ring-emerald-500/30">
                      {peer.name.charAt(0).toUpperCase()}
                    </div>
                    <div className="text-sm font-semibold">{peer.name}</div>
                    <div className="text-xs text-emerald-400">Connected</div>
                  </div>
                )}
                <div className="absolute bottom-3 left-3 px-2.5 py-1 rounded-lg bg-black/60 text-xs font-medium text-white flex items-center gap-1.5">
                  {peer.audioTrack ? <Mic className="w-3.5 h-3.5 text-emerald-400" /> : <MicOff className="w-3.5 h-3.5 text-rose-400" />}
                  {!peer.videoTrack && <VideoOff className="w-3.5 h-3.5 text-rose-400" />}
                  <span>{peer.name}</span>
                </div>
                {raisedHands[peer.userId] && (
                  <div className="absolute top-3 left-3 px-2.5 py-1 bg-amber-500 text-slate-950 rounded-full text-xs font-semibold flex items-center gap-1 shadow-lg">
                    <Hand className="w-3.5 h-3.5" /> Hand raised
                  </div>
                )}
                <button
                  onClick={() => setPinnedId((p) => (p === peer.userId ? null : peer.userId))}
                  title={pinnedId === peer.userId ? 'Unpin' : 'Pin to screen'}
                  className="absolute top-3 right-12 p-2 rounded-full bg-black/60 hover:bg-indigo-500 text-white cursor-pointer transition-colors"
                >
                  {pinnedId === peer.userId ? <PinOff className="w-4 h-4" /> : <Pin className="w-4 h-4" />}
                </button>
                <button
                  onClick={() => {
                    if (roomRef.current) {
                      const data = new TextEncoder().encode(
                        JSON.stringify({ type: 'kick', targetId: peer.userId })
                      );
                      roomRef.current.localParticipant.publishData(data, { reliable: true }).catch(() => {});
                    }
                  }}
                  title="Remove from huddle"
                  className="absolute top-3 right-3 p-2 rounded-full bg-black/60 hover:bg-rose-600 text-white cursor-pointer transition-colors"
                >
                  <UserX className="w-4 h-4" />
                </button>
              </div>
            ))}
          </div>

          {/* Bottom Controls */}
          <div className="px-6 py-4 bg-[#1E293B] border-t border-slate-700/80 flex items-center justify-center gap-3 relative">
            <button
              onClick={toggleMic}
              className={`p-3 rounded-xl transition-colors cursor-pointer ${
                micOn ? 'bg-slate-700 hover:bg-slate-600 text-white' : 'bg-rose-500/20 text-rose-400 border border-rose-500/30'
              }`}
              title={micOn ? 'Mute Mic' : 'Unmute Mic'}
            >
              {micOn ? <Mic className="w-5 h-5" /> : <MicOff className="w-5 h-5" />}
            </button>
            <button
              onClick={toggleCam}
              className={`p-3 rounded-xl transition-colors cursor-pointer ${
                camOn ? 'bg-indigo-600 text-white' : 'bg-slate-700 hover:bg-slate-600 text-slate-200'
              }`}
              title={camOn ? 'Turn Off Camera' : 'Turn On Camera'}
            >
              {camOn ? <Video className="w-5 h-5" /> : <VideoOff className="w-5 h-5" />}
            </button>
            <button
              onClick={toggleScreen}
              className={`p-3 rounded-xl transition-colors cursor-pointer ${
                screenOn ? 'bg-emerald-600 text-white' : 'bg-slate-700 hover:bg-slate-600 text-slate-200'
              }`}
              title="Share Screen"
            >
              <MonitorUp className="w-5 h-5" />
            </button>
            <button
              onClick={toggleHandRaise}
              className={`p-3 rounded-xl transition-colors cursor-pointer ${
                handRaised ? 'bg-amber-500 text-slate-950' : 'bg-slate-700 hover:bg-slate-600 text-slate-200'
              }`}
              title={handRaised ? 'Lower Hand' : 'Raise Hand'}
            >
              <Hand className="w-5 h-5" />
            </button>
            <div className="relative">
              <button
                onClick={() => setShowReactions(!showReactions)}
                className="p-3 rounded-xl bg-slate-700 hover:bg-slate-600 text-slate-200 cursor-pointer"
                title="Send Reaction"
              >
                <Smile className="w-5 h-5" />
              </button>
              {showReactions && (
                <div className="absolute bottom-14 left-1/2 -translate-x-1/2 bg-slate-800 border border-slate-700 rounded-xl p-1.5 flex gap-1 shadow-xl">
                  {['👍', '🎉', '❤️', '🔥'].map((e) => (
                    <button
                      key={e}
                      onClick={() => sendReaction(e)}
                      className="p-1.5 hover:bg-slate-700 rounded-lg text-lg cursor-pointer"
                    >
                      {e}
                    </button>
                  ))}
                </div>
              )}
            </div>
            <button
              onClick={() => {
                setChatOpen((v) => !v);
                setUnreadChat(0);
              }}
              className={`relative p-3 rounded-xl transition-colors cursor-pointer ${
                chatOpen ? 'bg-indigo-600 text-white' : 'bg-slate-700 hover:bg-slate-600 text-slate-200'
              }`}
              title="In-call messages"
            >
              <MessageSquare className="w-5 h-5" />
              {!chatOpen && unreadChat > 0 && (
                <span className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-rose-500 text-white text-[10px] font-bold flex items-center justify-center">
                  {unreadChat}
                </span>
              )}
            </button>
            <button
              onClick={() => {
                if (document.fullscreenElement) document.exitFullscreen?.().catch(() => {});
                onLeave();
              }}
              className="px-4 py-3 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-semibold text-sm flex items-center gap-2 cursor-pointer ml-2"
            >
              <PhoneOff className="w-4 h-4" />
              <span>Leave</span>
            </button>
          </div>
        </div>
        {peopleOpen && (
          <aside className="fixed inset-y-0 right-0 z-[95] w-full sm:w-80 bg-[#292a2d] border-l border-slate-700/80 flex flex-col shadow-2xl text-white">
            <div className="h-14 px-4 border-b border-slate-700/80 flex items-center justify-between">
              <span className="font-semibold text-sm">People ({1 + remotePeers.length})</span>
              <button
                onClick={() => setPeopleOpen(false)}
                className="p-1.5 rounded-full hover:bg-white/10 text-slate-300 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-3 space-y-2">
              <div className="flex items-center justify-between p-2.5 rounded-xl bg-[#3c4043]/60">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-8 h-8 rounded-full bg-indigo-600 flex items-center justify-center text-xs font-bold flex-shrink-0">
                    {(currentUser?.full_name || 'Y')[0].toUpperCase()}
                  </div>
                  <div className="text-xs font-semibold text-white truncate">
                    {currentUser?.full_name} (You)
                  </div>
                </div>
                <div className="flex items-center gap-1.5 flex-shrink-0">
                  {handRaised && <Hand className="w-3.5 h-3.5 text-amber-400" />}
                  {micOn ? <Mic className="w-3.5 h-3.5 text-slate-300" /> : <MicOff className="w-3.5 h-3.5 text-rose-400" />}
                </div>
              </div>
              {remotePeers.map((peer) => (
                <div key={peer.userId} className="flex items-center justify-between p-2.5 rounded-xl hover:bg-[#3c4043]/40">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="w-8 h-8 rounded-full bg-emerald-600 flex items-center justify-center text-xs font-bold flex-shrink-0">
                      {(peer.name || 'M')[0].toUpperCase()}
                    </div>
                    <div className="text-xs font-medium text-white truncate">{peer.name}</div>
                  </div>
                  <div className="flex items-center gap-1.5 flex-shrink-0">
                    {raisedHands[peer.userId] && <Hand className="w-3.5 h-3.5 text-amber-400" />}
                    {!peer.videoTrack && <VideoOff className="w-3.5 h-3.5 text-slate-400" />}
                  </div>
                </div>
              ))}
            </div>
          </aside>
        )}
        {chatOpen && (
          <aside className="fixed inset-y-0 right-0 z-[95] w-full sm:w-80 bg-[#292a2d] border-l border-slate-700/80 flex flex-col shadow-2xl text-white">
            <div className="h-14 px-4 border-b border-slate-700/80 flex items-center justify-between">
              <span className="font-semibold text-sm">In-call messages</span>
              <button
                onClick={() => setChatOpen(false)}
                className="p-1.5 rounded-full hover:bg-white/10 text-slate-300 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-4 space-y-3">
              {chatMessages.length === 0 ? (
                <p className="text-xs text-slate-400 text-center mt-8">
                  Messages can only be seen by people in the huddle and are deleted when it ends.
                </p>
              ) : (
                chatMessages.map((m) => (
                  <div key={m.id} className="text-xs space-y-0.5">
                    <div className="flex items-baseline gap-2">
                      <span className="font-semibold text-white">{m.sender}</span>
                      <span className="text-[10px] text-slate-400">{m.time}</span>
                    </div>
                    <p className="text-slate-200 break-words">{m.text}</p>
                  </div>
                ))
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
                className="p-2.5 rounded-full bg-indigo-500 text-white hover:bg-indigo-600 cursor-pointer"
                title="Send"
              >
                <Send className="w-4 h-4" />
              </button>
            </form>
          </aside>
        )}
      </div>
    );
  }

  // Minimized Bottom Bar
  return (
    <div className="fixed bottom-4 left-4 bg-[#1E293B] text-white rounded-xl shadow-2xl border border-slate-700 p-3 w-64 z-40">
      <div className="flex items-center justify-between mb-2.5">
        <div className="flex items-center gap-2 min-w-0">
          <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse flex-shrink-0" />
          <span className="text-xs font-bold truncate">#{channel.name || 'Huddle'}</span>
        </div>
        <div className="flex items-center gap-1">
          <span className="text-[11px] font-mono text-slate-400">{formatTime(seconds)}</span>
          <button
            onClick={() => setExpanded(true)}
            className="p-1 text-slate-400 hover:text-white rounded cursor-pointer"
            title="Expand Huddle"
          >
            <Maximize2 className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
      <div className="flex items-center gap-1.5">
        <button
          onClick={toggleMic}
          className={`flex-1 py-1.5 rounded-lg flex items-center justify-center cursor-pointer ${
            micOn ? 'bg-slate-700 hover:bg-slate-600 text-white' : 'bg-rose-500/20 text-rose-400'
          }`}
          title="Mute"
        >
          {micOn ? <Mic className="w-3.5 h-3.5" /> : <MicOff className="w-3.5 h-3.5" />}
        </button>
        <button
          onClick={toggleCam}
          className={`flex-1 py-1.5 rounded-lg flex items-center justify-center cursor-pointer ${
            camOn ? 'bg-indigo-600 text-white' : 'bg-slate-700 hover:bg-slate-600 text-slate-300'
          }`}
          title="Camera"
        >
          <Video className="w-3.5 h-3.5" />
        </button>
        <button
          onClick={toggleScreen}
          className={`flex-1 py-1.5 rounded-lg flex items-center justify-center cursor-pointer ${
            screenOn ? 'bg-emerald-600 text-white' : 'bg-slate-700 hover:bg-slate-600 text-slate-300'
          }`}
          title="Share Screen"
        >
          <MonitorUp className="w-3.5 h-3.5" />
        </button>
        <button
          onClick={onLeave}
          className="flex-1 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white flex items-center justify-center cursor-pointer"
          title="Leave Huddle"
        >
          <PhoneOff className="w-3.5 h-3.5" />
        </button>
      </div>
      {/* Keep remote audio alive even when minimized */}
      {remotePeers.map((peer) =>
        peer.audioTrack ? (
          <audio
            key={`min-${peer.userId}`}
            autoPlay
            playsInline
            ref={(el) => {
              if (el && peer.audioTrack) peer.audioTrack.attach(el);
            }}
          />
        ) : null,
      )}
      <div className="sr-only">
        <Headphones className="w-3 h-3" />
      </div>
    </div>
  );
};
