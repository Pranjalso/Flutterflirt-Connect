import React, { useEffect, useRef, useState } from 'react';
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
} from 'lucide-react';
import type { Socket } from 'socket.io-client';
import { Channel, User } from '../types';

interface HuddleWidgetProps {
  channel: Channel;
  currentUser: User | null;
  members?: User[];
  socket: Socket | null;
  defaultExpanded?: boolean;
  onLeave: () => void;
}

const HUDDLE_EMOJIS = ['👍', '🎉', '❤️', '🔥'];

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
  const [presenterId, setPresenterId] = useState<string | null>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const huddleContainerRef = useRef<HTMLDivElement>(null);
  const [seconds, setSeconds] = useState(0);
  const [floatingReactions, setFloatingReactions] = useState<Array<{ id: number; emoji: string }>>([]);
  const [showReactions, setShowReactions] = useState(false);

  const localVideoRef = useRef<HTMLVideoElement>(null);
  const screenVideoRef = useRef<HTMLVideoElement>(null);
  const audioStreamRef = useRef<MediaStream | null>(null);
  const camStreamRef = useRef<MediaStream | null>(null);
  const screenStreamRef = useRef<MediaStream | null>(null);
  const peersRef = useRef<Map<string, RTCPeerConnection>>(new Map());
  const pendingIceRef = useRef<Map<string, RTCIceCandidateInit[]>>(new Map());
  const [remotePeers, setRemotePeers] = useState<Array<{ userId: string; stream?: MediaStream }>>([]);

  // WebRTC Peer Connection + Socket.IO Huddle Room
  useEffect(() => {
    if (!socket) return;

    const createPeer = (remoteUserId: string, initiator: boolean) => {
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
      peersRef.current.set(remoteUserId, pc);

      audioStreamRef.current?.getTracks().forEach((t) => pc.addTrack(t, audioStreamRef.current!));
      camStreamRef.current?.getTracks().forEach((t) => pc.addTrack(t, camStreamRef.current!));

      pc.onicecandidate = (e) => {
        if (e.candidate) {
          socket.emit('huddle.signal', {
            channel_id: channel.id,
            to: remoteUserId,
            signal: { type: 'ice', candidate: e.candidate },
          });
        }
      };

      pc.ontrack = (e) => {
        setRemotePeers((prev) => {
          const existingPeer = prev.find((p) => p.userId === remoteUserId);
          const tracks = existingPeer?.stream ? [...existingPeer.stream.getTracks()] : [];
          const incomingTracks = e.streams[0] ? e.streams[0].getTracks() : [e.track];
          for (const t of incomingTracks) {
            if (!tracks.some((ex) => ex.id === t.id)) {
              tracks.push(t);
            }
          }
          const mergedStream = new MediaStream(tracks);
          return existingPeer
            ? prev.map((p) => (p.userId === remoteUserId ? { ...p, stream: mergedStream } : p))
            : [...prev, { userId: remoteUserId, stream: mergedStream }];
        });
      };

      if (initiator) {
        pc.createOffer()
          .then((offer) => pc.setLocalDescription(offer).then(() => offer))
          .then((offer) => {
            socket.emit('huddle.signal', {
              channel_id: channel.id,
              to: remoteUserId,
              signal: { type: 'offer', sdp: offer },
            });
          })
          .catch(() => {});
      }
      return pc;
    };

    const joinRoom = () => {
      const joinHuddleRoom = () => {
        socket.emit('huddle.join', { channel_id: channel.id });
      };
      if (socket.connected) joinHuddleRoom();
      socket.on('connect', joinHuddleRoom);
    };
    if (socket.connected) joinRoom();
    socket.on('connect', joinRoom);

    const onPeerJoined = ({ user_id }: { user_id: string }) => {
      if (user_id === currentUser?.id) return;
      setRemotePeers((prev) => (prev.some((p) => p.userId === user_id) ? prev : [...prev, { userId: user_id }]));
      const isInitiator = (currentUser?.id || '') < user_id;
      createPeer(user_id, isInitiator);
    };

    const onPeerLeft = ({ user_id }: { user_id: string }) => {
      peersRef.current.get(user_id)?.close();
      peersRef.current.delete(user_id);
      setRemotePeers((prev) => prev.filter((p) => p.userId !== user_id));
    };

    const onSignal = async ({ from, signal }: { from: string; signal: any }) => {
      let pc = peersRef.current.get(from);
      if (!pc) pc = createPeer(from, false);
      if (signal.type === 'offer') {
        if (pc.signalingState !== 'stable') {
          const isPolite = (currentUser?.id || '') > from;
          if (!isPolite) return;
          await pc.setLocalDescription({ type: 'rollback' }).catch(() => {});
        }
        await pc.setRemoteDescription(new RTCSessionDescription(signal.sdp));
        const queued = pendingIceRef.current.get(from) || [];
        pendingIceRef.current.delete(from);
        for (const cand of queued) {
          await pc.addIceCandidate(new RTCIceCandidate(cand)).catch(() => {});
        }
        const answer = await pc.createAnswer();
        await pc.setLocalDescription(answer);
        socket.emit('huddle.signal', {
          channel_id: channel.id,
          to: from,
          signal: { type: 'answer', sdp: answer },
        });
      } else if (signal.type === 'answer') {
        await pc.setRemoteDescription(new RTCSessionDescription(signal.sdp));
        const queued = pendingIceRef.current.get(from) || [];
        pendingIceRef.current.delete(from);
        for (const cand of queued) {
          await pc.addIceCandidate(new RTCIceCandidate(cand)).catch(() => {});
        }
      } else if (signal.type === 'ice' && signal.candidate) {
        if (pc.remoteDescription) {
          await pc.addIceCandidate(new RTCIceCandidate(signal.candidate)).catch(() => {});
        } else {
          const list = pendingIceRef.current.get(from) || [];
          list.push(signal.candidate);
          pendingIceRef.current.set(from, list);
        }
      }
    };

    const onPeers = (p: { channel_id: string; peers: string[] }) => {
      if (p.channel_id !== channel.id || !Array.isArray(p.peers)) return;
      p.peers.forEach((peerId) => {
        if (peerId && peerId !== currentUser?.id) {
          onPeerJoined({ user_id: peerId });
        }
      });
    };

    socket.on('huddle.peers', onPeers);
    socket.on('huddle.peer_joined', onPeerJoined);
    socket.on('huddle.peer_left', onPeerLeft);
    socket.on('huddle.signal', onSignal);

    return () => {
      socket.emit('huddle.leave', { channel_id: channel.id });
      socket.off('connect', joinRoom);
      socket.off('huddle.peers', onPeers);
      socket.off('huddle.peer_joined', onPeerJoined);
      socket.off('huddle.peer_left', onPeerLeft);
      socket.off('huddle.signal', onSignal);
      peersRef.current.forEach((pc) => pc.close());
      peersRef.current.clear();
    };
  }, [socket, channel.id, currentUser?.id]);

  // Live duration timer
  useEffect(() => {
    const t = setInterval(() => setSeconds((s) => s + 1), 1000);
    return () => clearInterval(t);
  }, []);

  // Request microphone on huddle join (gracefully handle if permission denied)
  useEffect(() => {
    navigator.mediaDevices
      ?.getUserMedia({ audio: true })
      .then(async (stream) => {
        audioStreamRef.current = stream;
        const audioTrack = stream.getAudioTracks()[0];
        if (!audioTrack) return;
        for (const [peerId, pc] of peersRef.current.entries()) {
          const sender = pc.getSenders().find((s) => s.track?.kind === 'audio');
          if (sender) {
            await sender.replaceTrack(audioTrack);
          } else {
            pc.addTrack(audioTrack, stream);
            const offer = await pc.createOffer();
            await pc.setLocalDescription(offer);
            socket?.emit('huddle.signal', {
              channel_id: channel.id,
              to: peerId,
              signal: { type: 'offer', sdp: offer },
            });
          }
        }
      })
      .catch(() => {
        setMicOn(false);
      });

    return () => {
      audioStreamRef.current?.getTracks().forEach((tr) => tr.stop());
      camStreamRef.current?.getTracks().forEach((tr) => tr.stop());
      screenStreamRef.current?.getTracks().forEach((tr) => tr.stop());
    };
  }, []);

  // Listen for realtime huddle reactions
  useEffect(() => {
    if (!socket) return;
    const handler = (p: { channel_id: string; emoji: string }) => {
      if (p.channel_id !== channel.id) return;
      const id = Date.now() + Math.random();
      setFloatingReactions((prev) => [...prev, { id, emoji: p.emoji }]);
      setTimeout(() => {
        setFloatingReactions((prev) => prev.filter((r) => r.id !== id));
      }, 2500);
    };
    socket.on('huddle.reaction', handler);
    return () => {
      socket.off('huddle.reaction', handler);
    };
  }, [socket, channel.id]);

  const toggleMic = () => {
    const next = !micOn;
    setMicOn(next);
    audioStreamRef.current?.getAudioTracks().forEach((t) => (t.enabled = next));
  };

  const toggleCam = async () => {
    if (camOn) {
      camStreamRef.current?.getTracks().forEach((t) => t.stop());
      camStreamRef.current = null;
      setCamOn(false);
      if (!screenOn) await broadcastVideoTrack(null, null);
    } else {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ video: true });
        camStreamRef.current = stream;
        setCamOn(true);
        setExpanded(true);
        const camTrack = stream.getVideoTracks()[0];
        if (!screenOn && camTrack) await broadcastVideoTrack(camTrack, stream);
        setTimeout(() => {
          if (localVideoRef.current) localVideoRef.current.srcObject = stream;
        }, 50);
      } catch {
        setCamOn(false);
      }
    }
  };

  const broadcastVideoTrack = async (track: MediaStreamTrack | null, stream: MediaStream | null) => {
    for (const [peerId, pc] of peersRef.current.entries()) {
      const sender = pc.getSenders().find((s) => s.track?.kind === 'video');
      if (sender) {
        await sender.replaceTrack(track);
      } else if (track && stream) {
        pc.addTrack(track, stream);
        const offer = await pc.createOffer();
        await pc.setLocalDescription(offer);
        socket?.emit('huddle.signal', {
          channel_id: channel.id,
          to: peerId,
          signal: { type: 'offer', sdp: offer },
        });
      }
    }
  };

  const toggleScreen = async () => {
    if (screenOn) {
      screenStreamRef.current?.getTracks().forEach((t) => t.stop());
      screenStreamRef.current = null;
      setScreenOn(false);
      setPresenterId((prev) => (prev === currentUser?.id ? null : prev));
      socket?.emit('huddle.screen_share', { channel_id: channel.id, sharing: false });
      const camTrack = camOn ? camStreamRef.current?.getVideoTracks()[0] || null : null;
      await broadcastVideoTrack(camTrack, camStreamRef.current);
    } else {
      try {
        const stream = await navigator.mediaDevices.getDisplayMedia({ video: true });
        screenStreamRef.current = stream;
        setScreenOn(true);
        setPresenterId(currentUser?.id || null);
        socket?.emit('huddle.screen_share', { channel_id: channel.id, sharing: true });
        setExpanded(true);
        const screenTrack = stream.getVideoTracks()[0];
        screenTrack.onended = async () => {
          setScreenOn(false);
          setPresenterId((prev) => (prev === currentUser?.id ? null : prev));
          socket?.emit('huddle.screen_share', { channel_id: channel.id, sharing: false });
          screenStreamRef.current = null;
          const camTrack = camOn ? camStreamRef.current?.getVideoTracks()[0] || null : null;
          await broadcastVideoTrack(camTrack, camStreamRef.current);
        };
        await broadcastVideoTrack(screenTrack, stream);
        setTimeout(() => {
          if (screenVideoRef.current) screenVideoRef.current.srcObject = stream;
        }, 50);
      } catch {
        setScreenOn(false);
      }
    }
  };

  const sendReaction = (emoji: string) => {
    socket?.emit('huddle.reaction', { channel_id: channel.id, emoji });
    setShowReactions(false);
  };

  const formatTime = (s: number) => {
    const m = Math.floor(s / 60);
    const rem = s % 60;
    return `${String(m).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
  };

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
              <span className="px-2 py-0.5 rounded-full bg-slate-800 text-slate-300 text-[11px] font-medium">
                {1 + remotePeers.length} in meeting
              </span>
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
            className={`relative overflow-y-auto bg-[#0F172A] p-4 grid gap-4 items-stretch justify-items-stretch ${
              isFullscreen ? 'flex-1 min-h-0' : 'min-h-[24rem] max-h-[75vh]'
            } ${
              presenterId
                ? 'grid-cols-1 lg:grid-cols-4'
                : remotePeers.length > 0
                ? 'grid-cols-1 sm:grid-cols-2'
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
              className={`w-full h-full min-h-[220px] rounded-2xl bg-slate-900/90 border border-slate-700/70 flex flex-col items-center justify-center overflow-hidden relative ${
                presenterId === currentUser?.id ? 'lg:col-span-3 lg:order-first bg-black' : ''
              }`}
            >
              {screenOn ? (
                <video ref={screenVideoRef} autoPlay playsInline muted className="h-full w-full object-contain rounded-xl" />
              ) : camOn ? (
                <video ref={localVideoRef} autoPlay playsInline muted className="h-full w-full object-cover rounded-xl" />
              ) : (
                <div className="flex flex-col items-center gap-3">
                  <div className="w-20 h-20 rounded-2xl bg-gradient-to-br from-indigo-500 to-violet-600 text-white font-bold text-2xl flex items-center justify-center shadow-lg ring-4 ring-emerald-500/30">
                    {currentUser?.full_name?.charAt(0) || 'U'}
                  </div>
                  <div className="text-sm font-semibold">{currentUser?.full_name} (You)</div>
                  <div className="text-xs text-emerald-400">
                    {micOn ? 'Microphone active' : 'Microphone muted'}
                  </div>
                </div>
              )}
              {(camOn || screenOn) && (
                <div className="absolute bottom-3 left-3 px-2.5 py-1 rounded-lg bg-black/60 text-xs font-medium text-white">
                  {currentUser?.full_name} (You)
                </div>
              )}
            </div>

            {/* Remote Peer Tiles */}
            {remotePeers.map((peer) => {
              const peerUser = members.find((m) => m.id === peer.userId);
              const peerName = peerUser?.full_name || 'Teammate';
              const hasVideo = peer.stream && peer.stream.getVideoTracks().length > 0;
              return (
                <div
                  key={peer.userId}
                  className={`w-full h-full min-h-[220px] rounded-2xl bg-slate-900/90 border border-slate-700/70 flex flex-col items-center justify-center overflow-hidden relative ${
                    presenterId === peer.userId ? 'lg:col-span-3 lg:order-first bg-black' : ''
                  }`}
                >
                  {peer.stream && (
                    <audio
                      autoPlay
                      playsInline
                      onLoadedMetadata={(e) => { e.currentTarget.play().catch(() => {}); }}
                      ref={(el) => {
                        if (el && peer.stream && el.srcObject !== peer.stream) {
                          el.srcObject = peer.stream;
                          el.play().catch(() => {});
                        }
                      }}
                    />
                  )}
                  {hasVideo ? (
                    <video
                      autoPlay
                      playsInline
                      muted
                      onLoadedMetadata={(e) => { e.currentTarget.play().catch(() => {}); }}
                      className={`h-full w-full rounded-xl ${
                        presenterId === peer.userId ? 'object-contain bg-black' : 'object-cover'
                      }`}
                      ref={(el) => {
                        if (el && peer.stream && el.srcObject !== peer.stream) {
                          el.srcObject = peer.stream;
                          el.play().catch(() => {});
                        }
                      }}
                    />
                  ) : (
                    <div className="flex flex-col items-center gap-3">
                      <div className="w-20 h-20 rounded-2xl bg-gradient-to-br from-emerald-500 to-teal-600 text-white font-bold text-2xl flex items-center justify-center shadow-lg ring-4 ring-emerald-500/30">
                        {peerName.charAt(0).toUpperCase()}
                      </div>
                      <div className="text-sm font-semibold">{peerName}</div>
                      <div className="text-xs text-emerald-400">Connected</div>
                    </div>
                  )}
                  {hasVideo && (
                    <div className="absolute bottom-3 left-3 px-2.5 py-1 rounded-lg bg-black/60 text-xs font-medium text-white">
                      {peerName}
                    </div>
                  )}
                </div>
              );
            })}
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
            <div className="relative">
              <button
                onClick={() => setShowReactions(!showReactions)}
                className="p-3 rounded-xl bg-slate-700 hover:bg-slate-600 text-slate-200 cursor-pointer"
                title="Send Reaction"
              >
                <Smile className="w-5 h-5" />
              </button>
              {showReactions && (
                <div className="absolute bottom-14 left-0 bg-slate-800 border border-slate-700 rounded-xl p-2 flex gap-2 shadow-xl">
                  {HUDDLE_EMOJIS.map((e) => (
                    <button key={e} onClick={() => sendReaction(e)} className="text-lg hover:scale-125 transition-transform cursor-pointer">
                      {e}
                    </button>
                  ))}
                </div>
              )}
            </div>
            <button
              onClick={onLeave}
              className="px-4 py-3 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-semibold text-xs flex items-center gap-1.5 cursor-pointer ml-2"
            >
              <PhoneOff className="w-4 h-4" />
              <span>Leave</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  // Mini Docked Slack Huddle Card (Bottom-Left)
  return (
    <div className="fixed bottom-4 left-20 z-40 w-60 bg-[#1E293B] text-white rounded-2xl shadow-2xl border border-slate-700 p-3 space-y-2.5">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2 min-w-0">
          <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse flex-shrink-0" />
          <span className="text-xs font-bold truncate">#{channel.name || 'Huddle'}</span>
        </div>
        <div className="flex items-center gap-1">
          <span className="text-[10px] text-slate-400 font-mono">{formatTime(seconds)}</span>
          <button
            onClick={() => setExpanded(true)}
            title="Expand Huddle"
            className="p-1 text-slate-400 hover:text-white rounded cursor-pointer"
          >
            <Maximize2 className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      <div className="flex items-center justify-between gap-1.5">
        <button
          onClick={toggleMic}
          className={`flex-1 py-1.5 rounded-lg flex items-center justify-center cursor-pointer ${
            micOn ? 'bg-slate-700 hover:bg-slate-600' : 'bg-rose-500/20 text-rose-400'
          }`}
          title={micOn ? 'Mute' : 'Unmute'}
        >
          {micOn ? <Mic className="w-3.5 h-3.5" /> : <MicOff className="w-3.5 h-3.5" />}
        </button>
        <button
          onClick={toggleCam}
          className="flex-1 py-1.5 rounded-lg bg-slate-700 hover:bg-slate-600 flex items-center justify-center cursor-pointer"
          title="Camera"
        >
          <Video className="w-3.5 h-3.5" />
        </button>
        <button
          onClick={toggleScreen}
          className="flex-1 py-1.5 rounded-lg bg-slate-700 hover:bg-slate-600 flex items-center justify-center cursor-pointer"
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
    </div>
  );
};
