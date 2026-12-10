import React, { useEffect, useRef, useState } from 'react';
import { io, Socket } from 'socket.io-client';
import { Hash, Lock, Pin, Star, Headphones, BarChart2, Search, ArrowLeft, ArrowRight, UserPlus, Menu, Shield, Home, MessageSquare, Users } from 'lucide-react';
import { apiRequest } from './api';
import { Channel, Message, User, Workspace } from './types';
import { WorkspaceRail, ChannelsSidebar } from './components/Sidebar';
import { MessageItem } from './components/MessageItem';
import { MessageComposer } from './components/MessageComposer';
import { ThreadPanel } from './components/ThreadPanel';
import { AuthModal } from './components/AuthModal';
import { CreateChannelModal } from './components/CreateChannelModal';
import { CreateWorkspaceModal } from './components/CreateWorkspaceModal';
import { SearchModal } from './components/SearchModal';
import { NotificationsModal } from './components/NotificationsModal';
import { DirectMessageModal } from './components/DirectMessageModal';
import { LandingPage } from './components/LandingPage';
import { BrowseChannelsModal } from './components/BrowseChannelsModal';
import { PinnedMessagesModal } from './components/PinnedMessagesModal';
import { WorkspaceAdminModal } from './components/WorkspaceAdminModal';
import { ProfilePanel } from './components/ProfilePanel';
import { CollaborationHubModal } from './components/CollaborationHubModal';
import { PollsModal } from './components/PollsModal';
import { HuddlesView } from './components/HuddlesView';
import { DirectoriesView } from './components/DirectoriesView';
import { HuddleWidget } from './components/HuddleWidget';
import { AdminConsoleModal } from './components/AdminConsoleModal';
import { InstantMeetRoom } from './components/InstantMeetRoom';

export const App: React.FC = () => {
  const [user, setUser] = useState<User | null>(null);
  const [token, setToken] = useState<string | null>(() => {
    const params = new URLSearchParams(window.location.search);
    const huddleParam = params.get('huddle');
    if (huddleParam) {
      sessionStorage.setItem('ff_pending_huddle', huddleParam);
    }
    const access = params.get('access_token');
    const refresh = params.get('refresh_token');
    if (access) {
      localStorage.setItem('ff_access_token', access);
      if (refresh) localStorage.setItem('ff_refresh_token', refresh);
      window.history.replaceState({}, '', window.location.pathname);
      return access;
    }
    if (huddleParam) {
      window.history.replaceState({}, '', window.location.pathname);
    }
    return localStorage.getItem('ff_access_token');
  });
  const [workspaces, setWorkspaces] = useState<Workspace[]>([]);
  const [currentWorkspace, setCurrentWorkspace] = useState<Workspace | null>(null);
  const [channels, setChannels] = useState<Channel[]>([]);
  const [selectedChannel, setSelectedChannel] = useState<Channel | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [threadMessage, setThreadMessage] = useState<Message | null>(null);
  const [typingUsers, setTypingUsers] = useState<string[]>([]);
  const [onlineCount, setOnlineCount] = useState<number>(1);
  const [usersMap, setUsersMap] = useState<Record<string, string>>({});
  const [membersList, setMembersList] = useState<User[]>([]);
  const [starredIds, setStarredIds] = useState<string[]>([]);
  const [activeHuddle, setActiveHuddle] = useState<any | null>(null);
  const [huddleDefaultExpanded, setHuddleDefaultExpanded] = useState(false);
  const [incomingHuddleInvite, setIncomingHuddleInvite] = useState<{
    channel_id: string;
    channel_name: string;
    started_by_name: string;
  } | null>(null);
  const [pendingInstantMeet, setPendingInstantMeet] = useState(false);
  const [instantMeetModal, setInstantMeetModal] = useState<{
    channelId: string;
    channelName: string;
    link: string;
  } | null>(null);
  const [instantMeetCopied, setInstantMeetCopied] = useState(false);
  const [instantMeetRoom, setInstantMeetRoom] = useState<{
    roomId: string;
    isHost: boolean;
  } | null>(() => {
    const m = new URLSearchParams(window.location.search).get('meet');
    return m ? { roomId: m, isHost: false } : null;
  });
  const [inWorkspace, setInWorkspace] = useState<boolean>(
    () => localStorage.getItem('ff_in_workspace') === 'true'
  );
  const [loadingAuth, setLoadingAuth] = useState<boolean>(!!localStorage.getItem('ff_access_token'));

  const enterWorkspace = (ws: Workspace) => {
    setCurrentWorkspace(ws);
    setInWorkspace(true);
    localStorage.setItem('ff_in_workspace', 'true');
  };

  const joinHuddleByChannelId = async (channelId: string, wsList: Workspace[]) => {
    try {
      for (const ws of wsList) {
        const wsChannels = await apiRequest<Channel[]>(`/workspaces/${ws.id}/channels`);
        const target = wsChannels.find((c) => c.id === channelId);
        if (target) {
          enterWorkspace(ws);
          setChannels(wsChannels);
          setSelectedChannel(target);
          let huddle = await apiRequest<any>(`/channels/${target.id}/huddle`).catch(() => null);
          if (!huddle) {
            huddle = await apiRequest<any>(`/channels/${target.id}/huddle/start`, {
              method: 'POST',
            });
          }
          setActiveHuddle(huddle);
          setHuddleDefaultExpanded(true);
          return;
        }
      }
    } catch (err) {
      console.error('Failed to join huddle by link:', err);
    }
  };

  const handleInstantMeet = () => {
    const roomId = Math.random().toString(36).slice(2, 10);
    setInstantMeetRoom({ roomId, isHost: true });
  };

  // Modals
  const [showAuthModal, setShowAuthModal] = useState<boolean>(false);
  const [authMode, setAuthMode] = useState<'login' | 'register'>('login');
  const [showCreateChannel, setShowCreateChannel] = useState(false);
  const [showCreateWorkspace, setShowCreateWorkspace] = useState(false);
  const [showSearch, setShowSearch] = useState(false);
  const [showNotifications, setShowNotifications] = useState(false);
  const [showDMModal, setShowDMModal] = useState(false);
  const [showBrowseChannels, setShowBrowseChannels] = useState(false);
  const [showPins, setShowPins] = useState(false);
  const [showWorkspaceAdmin, setShowWorkspaceAdmin] = useState(false);
  const [activeProfileUser, setActiveProfileUser] = useState<User | null>(null);
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [showAdminConsole, setShowAdminConsole] = useState(false);
  const [showHub, setShowHub] = useState(false);
  const [showPolls, setShowPolls] = useState(false);
  const [activeNav, setActiveNav] = useState<'home' | 'dms' | 'huddles' | 'directories'>('home');
  const [pendingInviteToken, setPendingInviteToken] = useState<string | null>(() => {
    const m = window.location.pathname.match(/^\/invite\/([^/]+)/);
    return m ? m[1] : null;
  });
  const [inviteError, setInviteError] = useState<string | null>(null);

  const socketRef = useRef<Socket | null>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  };

  // Keyboard shortcut ⌘K / Ctrl+K for search
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === 'k') {
        e.preventDefault();
        setShowSearch(true);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  // Load user profile & workspaces
  useEffect(() => {
    if (!token) {
      setLoadingAuth(false);
      if (sessionStorage.getItem('ff_pending_huddle')) {
        setAuthMode('login');
        setShowAuthModal(true);
      }
      return;
    }
    setLoadingAuth(true);
    apiRequest<{ user: User; workspaces: Workspace[] }>('/auth/me')
      .then((res) => {
        const wsList = res.workspaces || [];
        setUser(res.user);
        setWorkspaces(wsList);
        if (wsList.length > 0) {
          setCurrentWorkspace((prev) => {
            if (!prev) return wsList[0];
            const exists = wsList.find((w) => w.id === prev.id);
            return exists || wsList[0];
          });
        }
        const pendingHuddle = sessionStorage.getItem('ff_pending_huddle');
        if (pendingHuddle) {
          sessionStorage.removeItem('ff_pending_huddle');
          joinHuddleByChannelId(pendingHuddle, wsList);
        } else if (sessionStorage.getItem('ff_pending_instant_meet')) {
          sessionStorage.removeItem('ff_pending_instant_meet');
          handleInstantMeet();
        }
      })
      .catch((err) => {
        console.error('Session expired:', err);
        localStorage.clear();
        setToken(null);
        setInWorkspace(false);
      })
      .finally(() => {
        setLoadingAuth(false);
      });
  }, [token]);

  // Load channels & members when current workspace changes
  useEffect(() => {
    if (!currentWorkspace) {
      setChannels([]);
      setSelectedChannel(null);
      return;
    }
    apiRequest<Channel[]>(`/workspaces/${currentWorkspace.id}/channels`)
      .then((data) => {
        const channelList = Array.isArray(data) ? data : [];
        setChannels(channelList);
        setSelectedChannel((prev) => {
          if (!prev) return channelList[0] || null;
          const match = channelList.find((c) => c.id === prev.id);
          return match || channelList[0] || null;
        });
      })
      .catch((err) => console.error(err));

    apiRequest<User[]>(`/workspaces/${currentWorkspace.id}/members`)
      .then((members) => {
        if (Array.isArray(members)) {
          setMembersList(members);
          const map: Record<string, string> = {};
          members.forEach((m) => {
            map[m.id.toLowerCase()] = m.full_name || m.display_name || m.email;
          });
          setUsersMap(map);
          const online = members.filter((m) => m.presence === 'active').length;
          setOnlineCount(online || 1);
        }
      })
      .catch((err) => console.error(err));

    apiRequest<string[]>(`/workspaces/${currentWorkspace.id}/starred`)
      .then((ids) => setStarredIds(Array.isArray(ids) ? ids : []))
      .catch(() => {});
  }, [currentWorkspace?.id]);

  // Load messages when selected channel changes
  useEffect(() => {
    if (!selectedChannel) return;
    apiRequest<{ messages: Message[] }>(`/channels/${selectedChannel.id}/messages?limit=50`)
      .then((res) => {
        setMessages(res.messages || []);
        setTimeout(scrollToBottom, 100);
      })
      .catch((err) => console.error(err));

    // Load active huddle
    apiRequest(`/channels/${selectedChannel.id}/huddle`)
      .then((h) => setActiveHuddle(h || null))
      .catch(() => setActiveHuddle(null));

    // Mark channel read
    if (selectedChannel.unread && selectedChannel.unread > 0) {
      apiRequest(`/channels/${selectedChannel.id}/read`, {
        method: 'POST',
        body: JSON.stringify({ seq: 999999 }),
      }).catch(() => { });
      setChannels((prev) =>
        prev.map((c) => (c.id === selectedChannel.id ? { ...c, unread: 0 } : c))
      );
    }
  }, [selectedChannel?.id]);

  // Setup WebSocket connection
  useEffect(() => {
    if (!token) return;

    const wsUrl = import.meta.env.VITE_WS_URL || 'http://localhost:4100';
    const socket = io(wsUrl, {
      auth: (cb) => cb({ token: localStorage.getItem('access_token') || token }),
      transports: ['websocket', 'polling'],
    });
    socketRef.current = socket;

    socket.on('message.new', (msg: Message) => {
      if (selectedChannel && msg.channel_id === selectedChannel.id) {
        setMessages((prev) => (prev.some((m) => m.id === msg.id) ? prev : [...prev, msg]));
        setTimeout(scrollToBottom, 50);
      } else {
        setChannels((prev) =>
          prev.map((c) =>
            c.id === msg.channel_id ? { ...c, unread: (c.unread || 0) + 1 } : c
          )
        );
      }
    });

    socket.on('message.updated', (updated: Partial<Message> & { id: string }) => {
      setMessages((prev) =>
        prev.map((m) => (m.id === updated.id ? { ...m, ...updated } : m))
      );
    });

    socket.on('message.deleted', ({ id }: { id: string }) => {
      setMessages((prev) => prev.filter((m) => m.id !== id));
    });

    socket.on('reaction.added', () => {
      if (selectedChannel) {
        apiRequest<{ messages: Message[] }>(`/channels/${selectedChannel.id}/messages?limit=50`)
          .then((res) => setMessages(res.messages || []));
      }
    });

    socket.on('reaction.removed', () => {
      if (selectedChannel) {
        apiRequest<{ messages: Message[] }>(`/channels/${selectedChannel.id}/messages?limit=50`)
          .then((res) => setMessages(res.messages || []));
      }
    });

    socket.on('typing', ({ user_id }: { channel_id: string; user_id: string }) => {
      setTypingUsers((prev) => [...new Set([...prev, user_id])]);
      setTimeout(() => {
        setTypingUsers((prev) => prev.filter((id) => id !== user_id));
      }, 3000);
    });

    socket.on('huddle.invite', (data: { channel_id: string; channel_name: string; started_by: string; started_by_name: string }) => {
      if (data.started_by !== user?.id) {
        setIncomingHuddleInvite({
          channel_id: data.channel_id,
          channel_name: data.channel_name,
          started_by_name: data.started_by_name,
        });
      }
    });

    socket.on('presence.changed', ({ user_id, presence }: { user_id?: string; presence?: string }) => {
      if (user_id && presence) {
        setMembersList((prev) =>
          prev.map((m) => (m.id === user_id ? { ...m, presence: presence as User['presence'] } : m))
        );
      }
      if (currentWorkspace) {
        apiRequest<User[]>(`/workspaces/${currentWorkspace.id}/members`).then((members) => {
          setMembersList(members);
          const online = members.filter((m) => m.presence === 'active').length;
          setOnlineCount(online || 1);
        }).catch(() => {});
      }
    });

    socket.on('member.joined', () => {
      if (currentWorkspace) {
        apiRequest<User[]>(`/workspaces/${currentWorkspace.id}/members`).then((members) => {
          setMembersList(members);
          const online = members.filter((m) => m.presence === 'active').length;
          setOnlineCount(online || 1);
        }).catch(() => {});
      }
    });

    const heartbeatInterval = setInterval(() => {
      socket.emit('heartbeat');
    }, 30000);

    return () => {
      clearInterval(heartbeatInterval);
      socket.disconnect();
    };
  }, [token, selectedChannel?.id, currentWorkspace?.id]);

  const handleSendMessage = async (body: string, fileIds?: string[]) => {
    if (!selectedChannel) return;
    try {
      const msg = await apiRequest<Message>(`/channels/${selectedChannel.id}/messages`, {
        method: 'POST',
        body: JSON.stringify({ body, file_ids: fileIds }),
      });
      if (msg && msg.id) {
        setMessages((prev) => (prev.some((m) => m.id === msg.id) ? prev : [...prev, msg]));
        setTimeout(scrollToBottom, 50);
      }
    } catch (err) {
      console.error('Failed to send message:', err);
    }
  };

  const handleAddReaction = async (messageId: string, emoji: string) => {
    try {
      await apiRequest(`/messages/${messageId}/reactions`, {
        method: 'POST',
        body: JSON.stringify({ emoji }),
      });
    } catch (err) {
      console.error(err);
    }
  };

  const handleRemoveReaction = async (messageId: string, emoji: string) => {
    try {
      await apiRequest(`/messages/${messageId}/reactions/${encodeURIComponent(emoji)}`, {
        method: 'DELETE',
      });
    } catch (err) {
      console.error(err);
    }
  };

  const handlePinMessage = async (messageId: string) => {
    try {
      await apiRequest(`/messages/${messageId}/pin`, { method: 'POST' });
    } catch (err) {
      console.error(err);
    }
  };

  const handleSaveMessage = async (messageId: string) => {
    try {
      await apiRequest(`/messages/${messageId}/save`, { method: 'POST', body: JSON.stringify({}) });
    } catch (err) {
      console.error(err);
    }
  };

  const handleToggleStar = async () => {
    if (!selectedChannel) return;
    const isStarred = starredIds.includes(selectedChannel.id);
    await apiRequest(`/channels/${selectedChannel.id}/star`, { method: isStarred ? 'DELETE' : 'POST' });
    setStarredIds((prev) =>
      isStarred ? prev.filter((id) => id !== selectedChannel.id) : [...prev, selectedChannel.id]
    );
  };

  const handleToggleHuddle = async () => {
    if (!selectedChannel) return;
    if (activeHuddle) {
      await apiRequest(`/channels/${selectedChannel.id}/huddle/end`, { method: 'POST' });
      setActiveHuddle(null);
    } else {
      const h = await apiRequest(`/channels/${selectedChannel.id}/huddle/start`, { method: 'POST' });
      setActiveHuddle(h);
    }
  };

  const handleDeleteMessage = async (messageId: string) => {
    try {
      await apiRequest(`/messages/${messageId}`, { method: 'DELETE' });
    } catch (err) {
      console.error(err);
    }
  };

  const handleEditMessage = async (messageId: string, newBody: string) => {
    try {
      await apiRequest(`/messages/${messageId}`, {
        method: 'PATCH',
        body: JSON.stringify({ body: newBody }),
      });
    } catch (err) {
      console.error(err);
    }
  };

  const handleTyping = () => {
    if (selectedChannel && socketRef.current) {
      socketRef.current.emit('typing', { channel_id: selectedChannel.id });
    }
  };

  const handleLogout = () => {
    localStorage.clear();
    setToken(null);
    setUser(null);
    setInWorkspace(false);
    setShowAuthModal(false);
  };

  const acceptInvite = async (invToken: string) => {
    try {
      setInviteError(null);
      const res = await apiRequest<{ workspace_id: string }>(`/invites/${invToken}/accept`, {
        method: 'POST',
      });
      setPendingInviteToken(null);
      window.history.replaceState({}, '', '/');
      const me = await apiRequest<{ user: User; workspaces: Workspace[] }>('/auth/me');
      setWorkspaces(me.workspaces || []);
      const joined = (me.workspaces || []).find((w) => w.id === res.workspace_id) || me.workspaces?.[0];
      if (joined) enterWorkspace(joined);
    } catch (err: any) {
      setInviteError(err.message || 'Invalid or expired invite link');
    }
  };

  if (instantMeetRoom) {
    return (
      <InstantMeetRoom
        roomId={instantMeetRoom.roomId}
        isHost={instantMeetRoom.isHost}
        defaultName={user?.full_name || ''}
        onExit={() => {
          setInstantMeetRoom(null);
          window.history.replaceState({}, '', '/');
        }}
      />
    );
  }

  if (loadingAuth) {
    return (
      <div className="h-screen w-screen flex items-center justify-center bg-[#0B0F19] text-white">
        <div className="w-8 h-8 border-2 border-indigo-500 border-t-transparent rounded-full animate-spin" />
        {incomingHuddleInvite && (
        <div className="fixed top-14 right-4 z-[90] max-w-xs w-full bg-[#1E293B] border border-emerald-500/60 text-white rounded-2xl p-4 shadow-2xl">
          <div className="flex items-center gap-2 mb-1">
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 animate-pulse" />
            <span className="text-sm font-bold">Huddle Started</span>
          </div>
          <p className="text-xs text-slate-300 mb-3">
            <span className="font-semibold text-white">{incomingHuddleInvite.started_by_name}</span>{' '}
            started a huddle in{' '}
            <span className="font-semibold text-white">#{incomingHuddleInvite.channel_name}</span>
          </p>
          <div className="flex items-center justify-end gap-2">
            <button
              onClick={() => setIncomingHuddleInvite(null)}
              className="px-3 py-1.5 bg-slate-700 hover:bg-slate-600 text-xs font-semibold rounded-lg cursor-pointer"
            >
              Dismiss
            </button>
            <button
              onClick={() => {
                const url = `${window.location.origin}/?huddle=${incomingHuddleInvite.channel_id}`;
                const win = window.open(url, '_blank');
                if (!win) {
                  joinHuddleByChannelId(incomingHuddleInvite.channel_id, workspaces);
                }
                setIncomingHuddleInvite(null);
              }}
              className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold rounded-lg cursor-pointer"
            >
              Join Now
            </button>
          </div>
        </div>
      )}
    </div>
    );
  }

  if (pendingInviteToken) {
    return (
      <div className="h-screen w-screen flex items-center justify-center bg-[#0B0F19] p-4">
        <div className="bg-white rounded-2xl shadow-2xl max-w-md w-full p-8 text-center border border-slate-200 space-y-4">
          <div className="w-12 h-12 rounded-2xl bg-indigo-50 text-indigo-600 flex items-center justify-center mx-auto">
            <UserPlus className="w-6 h-6" />
            {incomingHuddleInvite && (
        <div className="fixed top-14 right-4 z-[90] max-w-xs w-full bg-[#1E293B] border border-emerald-500/60 text-white rounded-2xl p-4 shadow-2xl">
          <div className="flex items-center gap-2 mb-1">
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 animate-pulse" />
            <span className="text-sm font-bold">Huddle Started</span>
          </div>
          <p className="text-xs text-slate-300 mb-3">
            <span className="font-semibold text-white">{incomingHuddleInvite.started_by_name}</span>{' '}
            started a huddle in{' '}
            <span className="font-semibold text-white">#{incomingHuddleInvite.channel_name}</span>
          </p>
          <div className="flex items-center justify-end gap-2">
            <button
              onClick={() => setIncomingHuddleInvite(null)}
              className="px-3 py-1.5 bg-slate-700 hover:bg-slate-600 text-xs font-semibold rounded-lg cursor-pointer"
            >
              Dismiss
            </button>
            <button
              onClick={() => {
                const url = `${window.location.origin}/?huddle=${incomingHuddleInvite.channel_id}`;
                const win = window.open(url, '_blank');
                if (!win) {
                  joinHuddleByChannelId(incomingHuddleInvite.channel_id, workspaces);
                }
                setIncomingHuddleInvite(null);
              }}
              className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold rounded-lg cursor-pointer"
            >
              Join Now
            </button>
          </div>
        </div>
      )}
    </div>
          <h2 className="text-xl font-bold text-slate-900">Workspace Invitation</h2>
          <p className="text-sm text-slate-600">
            {token
              ? `Signed in as ${user?.email || 'your account'}. Click below to join the workspace.`
              : 'Sign in or create an account to accept this workspace invitation.'}
          </p>
          {inviteError && (
            <div className="p-3 bg-rose-50 border border-rose-200 text-rose-600 text-xs rounded-xl">
              {inviteError}
              {incomingHuddleInvite && (
        <div className="fixed top-14 right-4 z-[90] max-w-xs w-full bg-[#1E293B] border border-emerald-500/60 text-white rounded-2xl p-4 shadow-2xl">
          <div className="flex items-center gap-2 mb-1">
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 animate-pulse" />
            <span className="text-sm font-bold">Huddle Started</span>
          </div>
          <p className="text-xs text-slate-300 mb-3">
            <span className="font-semibold text-white">{incomingHuddleInvite.started_by_name}</span>{' '}
            started a huddle in{' '}
            <span className="font-semibold text-white">#{incomingHuddleInvite.channel_name}</span>
          </p>
          <div className="flex items-center justify-end gap-2">
            <button
              onClick={() => setIncomingHuddleInvite(null)}
              className="px-3 py-1.5 bg-slate-700 hover:bg-slate-600 text-xs font-semibold rounded-lg cursor-pointer"
            >
              Dismiss
            </button>
            <button
              onClick={() => {
                const url = `${window.location.origin}/?huddle=${incomingHuddleInvite.channel_id}`;
                const win = window.open(url, '_blank');
                if (!win) {
                  joinHuddleByChannelId(incomingHuddleInvite.channel_id, workspaces);
                }
                setIncomingHuddleInvite(null);
              }}
              className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold rounded-lg cursor-pointer"
            >
              Join Now
            </button>
          </div>
        </div>
      )}
    </div>
          )}
          {token ? (
            <div className="flex flex-col gap-2 pt-2">
              <button
                onClick={() => acceptInvite(pendingInviteToken)}
                className="w-full py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold rounded-xl cursor-pointer"
              >
                Accept & Join Workspace
              </button>
              {inviteError && (
                <button
                  onClick={() => {
                    localStorage.removeItem('ff_access_token');
                    localStorage.removeItem('ff_refresh_token');
                    setToken(null);
                    setUser(null);
                    setInviteError(null);
                  }}
                  className="w-full py-2 border border-slate-300 hover:bg-slate-50 text-slate-700 text-xs font-semibold rounded-xl cursor-pointer"
                >
                  Sign out & switch account
                </button>
              )}
              <button
                onClick={() => {
                  setPendingInviteToken(null);
                  window.history.replaceState({}, '', '/');
                }}
                className="text-xs text-slate-500 hover:text-slate-800 cursor-pointer"
              >
                Cancel
              </button>
              {incomingHuddleInvite && (
        <div className="fixed top-14 right-4 z-[90] max-w-xs w-full bg-[#1E293B] border border-emerald-500/60 text-white rounded-2xl p-4 shadow-2xl">
          <div className="flex items-center gap-2 mb-1">
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 animate-pulse" />
            <span className="text-sm font-bold">Huddle Started</span>
          </div>
          <p className="text-xs text-slate-300 mb-3">
            <span className="font-semibold text-white">{incomingHuddleInvite.started_by_name}</span>{' '}
            started a huddle in{' '}
            <span className="font-semibold text-white">#{incomingHuddleInvite.channel_name}</span>
          </p>
          <div className="flex items-center justify-end gap-2">
            <button
              onClick={() => setIncomingHuddleInvite(null)}
              className="px-3 py-1.5 bg-slate-700 hover:bg-slate-600 text-xs font-semibold rounded-lg cursor-pointer"
            >
              Dismiss
            </button>
            <button
              onClick={() => {
                const url = `${window.location.origin}/?huddle=${incomingHuddleInvite.channel_id}`;
                const win = window.open(url, '_blank');
                if (!win) {
                  joinHuddleByChannelId(incomingHuddleInvite.channel_id, workspaces);
                }
                setIncomingHuddleInvite(null);
              }}
              className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold rounded-lg cursor-pointer"
            >
              Join Now
            </button>
          </div>
        </div>
      )}
    </div>
          ) : (
            <div className="flex gap-3 pt-2">
              <button
                onClick={() => {
                  setAuthMode('login');
                  setShowAuthModal(true);
                }}
                className="flex-1 py-2.5 border border-slate-300 text-slate-800 text-sm font-semibold rounded-xl cursor-pointer"
              >
                Sign In
              </button>
              <button
                onClick={() => {
                  setAuthMode('register');
                  setShowAuthModal(true);
                }}
                className="flex-1 py-2.5 bg-indigo-600 text-white text-sm font-semibold rounded-xl cursor-pointer"
              >
                Create Account
              </button>
              {incomingHuddleInvite && (
        <div className="fixed top-14 right-4 z-[90] max-w-xs w-full bg-[#1E293B] border border-emerald-500/60 text-white rounded-2xl p-4 shadow-2xl">
          <div className="flex items-center gap-2 mb-1">
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 animate-pulse" />
            <span className="text-sm font-bold">Huddle Started</span>
          </div>
          <p className="text-xs text-slate-300 mb-3">
            <span className="font-semibold text-white">{incomingHuddleInvite.started_by_name}</span>{' '}
            started a huddle in{' '}
            <span className="font-semibold text-white">#{incomingHuddleInvite.channel_name}</span>
          </p>
          <div className="flex items-center justify-end gap-2">
            <button
              onClick={() => setIncomingHuddleInvite(null)}
              className="px-3 py-1.5 bg-slate-700 hover:bg-slate-600 text-xs font-semibold rounded-lg cursor-pointer"
            >
              Dismiss
            </button>
            <button
              onClick={() => {
                const url = `${window.location.origin}/?huddle=${incomingHuddleInvite.channel_id}`;
                const win = window.open(url, '_blank');
                if (!win) {
                  joinHuddleByChannelId(incomingHuddleInvite.channel_id, workspaces);
                }
                setIncomingHuddleInvite(null);
              }}
              className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold rounded-lg cursor-pointer"
            >
              Join Now
            </button>
          </div>
        </div>
      )}
    </div>
          )}
          {incomingHuddleInvite && (
        <div className="fixed top-14 right-4 z-[90] max-w-xs w-full bg-[#1E293B] border border-emerald-500/60 text-white rounded-2xl p-4 shadow-2xl">
          <div className="flex items-center gap-2 mb-1">
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 animate-pulse" />
            <span className="text-sm font-bold">Huddle Started</span>
          </div>
          <p className="text-xs text-slate-300 mb-3">
            <span className="font-semibold text-white">{incomingHuddleInvite.started_by_name}</span>{' '}
            started a huddle in{' '}
            <span className="font-semibold text-white">#{incomingHuddleInvite.channel_name}</span>
          </p>
          <div className="flex items-center justify-end gap-2">
            <button
              onClick={() => setIncomingHuddleInvite(null)}
              className="px-3 py-1.5 bg-slate-700 hover:bg-slate-600 text-xs font-semibold rounded-lg cursor-pointer"
            >
              Dismiss
            </button>
            <button
              onClick={() => {
                const url = `${window.location.origin}/?huddle=${incomingHuddleInvite.channel_id}`;
                const win = window.open(url, '_blank');
                if (!win) {
                  joinHuddleByChannelId(incomingHuddleInvite.channel_id, workspaces);
                }
                setIncomingHuddleInvite(null);
              }}
              className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold rounded-lg cursor-pointer"
            >
              Join Now
            </button>
          </div>
        </div>
      )}
    </div>
        {showAuthModal && (
          <AuthModal
            initialMode={authMode}
            onClose={() => setShowAuthModal(false)}
            onSuccess={(u, t) => {
              setUser(u);
              setToken(t);
              setShowAuthModal(false);
              acceptInvite(pendingInviteToken);
            }}
          />
        )}
        {incomingHuddleInvite && (
        <div className="fixed top-14 right-4 z-[90] max-w-xs w-full bg-[#1E293B] border border-emerald-500/60 text-white rounded-2xl p-4 shadow-2xl">
          <div className="flex items-center gap-2 mb-1">
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 animate-pulse" />
            <span className="text-sm font-bold">Huddle Started</span>
          </div>
          <p className="text-xs text-slate-300 mb-3">
            <span className="font-semibold text-white">{incomingHuddleInvite.started_by_name}</span>{' '}
            started a huddle in{' '}
            <span className="font-semibold text-white">#{incomingHuddleInvite.channel_name}</span>
          </p>
          <div className="flex items-center justify-end gap-2">
            <button
              onClick={() => setIncomingHuddleInvite(null)}
              className="px-3 py-1.5 bg-slate-700 hover:bg-slate-600 text-xs font-semibold rounded-lg cursor-pointer"
            >
              Dismiss
            </button>
            <button
              onClick={() => {
                const url = `${window.location.origin}/?huddle=${incomingHuddleInvite.channel_id}`;
                const win = window.open(url, '_blank');
                if (!win) {
                  joinHuddleByChannelId(incomingHuddleInvite.channel_id, workspaces);
                }
                setIncomingHuddleInvite(null);
              }}
              className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold rounded-lg cursor-pointer"
            >
              Join Now
            </button>
          </div>
        </div>
      )}
    </div>
    );
  }

  if (!token || !inWorkspace) {
    return (
      <>
        <LandingPage
          user={token ? user : null}
          workspaces={workspaces}
          onOpenAuth={(mode) => {
            setAuthMode(mode);
            setShowAuthModal(true);
          }}
          onLaunchWorkspace={(ws) => {
            enterWorkspace(ws);
          }}
          onCreateWorkspace={() => setShowCreateWorkspace(true)}
          onSwitchAccount={() => {
            handleLogout();
            setAuthMode('login');
            setShowAuthModal(true);
          }}
          onOpenProfile={() => user && setActiveProfileUser(user)}
          onInstantMeet={() => handleInstantMeet()}
        />
        {activeProfileUser && (
          <ProfilePanel
            profileUser={activeProfileUser}
            isOwnProfile={activeProfileUser.id === user?.id}
            workspaces={workspaces}
            variant="modal"
            onClose={() => setActiveProfileUser(null)}
            onUpdated={(updated) => {
              setUser(updated);
              setActiveProfileUser(updated);
            }}
            onLaunchWorkspace={(ws) => {
              setActiveProfileUser(null);
              enterWorkspace(ws);
            }}
            onLogout={() => {
              setActiveProfileUser(null);
              handleLogout();
            }}
          />
        )}
        {showAuthModal && (
          <AuthModal
            initialMode={authMode}
            onClose={() => setShowAuthModal(false)}
            onSuccess={(u, t) => {
              setUser(u);
              setToken(t);
              setShowAuthModal(false);
              apiRequest<{ user: User; workspaces: Workspace[] }>('/auth/me').then((res) => {
                const wsList = res.workspaces || [];
                setWorkspaces(wsList);
                if (wsList.length) setCurrentWorkspace(wsList[0]);
                const pendingHuddle = sessionStorage.getItem('ff_pending_huddle');
                if (pendingHuddle) {
                  sessionStorage.removeItem('ff_pending_huddle');
                  joinHuddleByChannelId(pendingHuddle, wsList);
                } else if (pendingInstantMeet || sessionStorage.getItem('ff_pending_instant_meet')) {
                  sessionStorage.removeItem('ff_pending_instant_meet');
                  setPendingInstantMeet(false);
                  handleInstantMeet();
                }
              });
            }}
          />
        )}
        {showCreateWorkspace && (
          <CreateWorkspaceModal
            onClose={() => setShowCreateWorkspace(false)}
            onCreated={(ws) => {
              setWorkspaces((prev) => [...prev, ws]);
              enterWorkspace(ws);
            }}
          />
        )}
      </>
    );
  }

  return (
    <div className="flex flex-col h-screen w-screen overflow-hidden bg-[#F8FAFC]">
      {/* Top Global Slack Bar */}
      <header className="h-11 bg-[#1E293B] border-b border-slate-700/70 px-3 flex items-center justify-between flex-shrink-0 select-none">
        <div className="flex items-center gap-1 md:w-48">
          <button
            onClick={() => setMobileSidebarOpen((v) => !v)}
            title="Toggle navigation"
            className="md:hidden p-1.5 text-slate-300 hover:text-white rounded-md hover:bg-white/10 cursor-pointer"
          >
            <Menu className="w-4 h-4" />
          </button>
          <button
            onClick={() => setActiveNav('home')}
            title="Home"
            className="hidden sm:inline-flex p-1.5 text-slate-400 hover:text-white rounded-md hover:bg-white/10 cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={() => setActiveNav('huddles')}
            title="Huddles"
            className="hidden sm:inline-flex p-1.5 text-slate-400 hover:text-white rounded-md hover:bg-white/10 cursor-pointer"
          >
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
          {incomingHuddleInvite && (
        <div className="fixed top-14 right-4 z-[90] max-w-xs w-full bg-[#1E293B] border border-emerald-500/60 text-white rounded-2xl p-4 shadow-2xl">
          <div className="flex items-center gap-2 mb-1">
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 animate-pulse" />
            <span className="text-sm font-bold">Huddle Started</span>
          </div>
          <p className="text-xs text-slate-300 mb-3">
            <span className="font-semibold text-white">{incomingHuddleInvite.started_by_name}</span>{' '}
            started a huddle in{' '}
            <span className="font-semibold text-white">#{incomingHuddleInvite.channel_name}</span>
          </p>
          <div className="flex items-center justify-end gap-2">
            <button
              onClick={() => setIncomingHuddleInvite(null)}
              className="px-3 py-1.5 bg-slate-700 hover:bg-slate-600 text-xs font-semibold rounded-lg cursor-pointer"
            >
              Dismiss
            </button>
            <button
              onClick={() => {
                const url = `${window.location.origin}/?huddle=${incomingHuddleInvite.channel_id}`;
                const win = window.open(url, '_blank');
                if (!win) {
                  joinHuddleByChannelId(incomingHuddleInvite.channel_id, workspaces);
                }
                setIncomingHuddleInvite(null);
              }}
              className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold rounded-lg cursor-pointer"
            >
              Join Now
            </button>
          </div>
        </div>
      )}
    </div>

        <button
          onClick={() => setShowSearch(true)}
          className="flex-1 max-w-xl h-7 bg-white/15 hover:bg-white/20 border border-white/10 rounded-lg px-2.5 sm:px-3 flex items-center justify-between text-xs text-slate-200 transition-colors cursor-pointer min-w-0"
        >
          <span className="flex items-center gap-2 truncate">
            <Search className="w-3.5 h-3.5 text-slate-300 flex-shrink-0" />
            <span className="truncate">Search {currentWorkspace?.name || 'Workspace'}</span>
          </span>
          <span className="hidden sm:inline text-[10px] text-slate-300 bg-black/25 px-1.5 py-0.5 rounded">⌘K</span>
        </button>

        <div className="flex items-center justify-end gap-2 md:w-48">
          {(currentWorkspace?.role === 'owner' || currentWorkspace?.role === 'admin') && (
            <>
              <button
                onClick={() => setShowAdminConsole(true)}
                className="px-2 sm:px-2.5 py-1 bg-white/10 hover:bg-white/20 text-white text-[11px] font-semibold rounded-md flex items-center gap-1 cursor-pointer"
                title="Admin Console"
              >
                <Shield className="w-3 h-3" />
                <span className="hidden sm:inline">Admin</span>
              </button>
              <button
                onClick={() => setShowWorkspaceAdmin(true)}
                className="px-2 sm:px-2.5 py-1 bg-white/10 hover:bg-white/20 text-white text-[11px] font-semibold rounded-md flex items-center gap-1 cursor-pointer"
              >
                <UserPlus className="w-3 h-3" />
                <span className="hidden sm:inline">Invite</span>
              </button>
            </>
          )}
          {incomingHuddleInvite && (
        <div className="fixed top-14 right-4 z-[90] max-w-xs w-full bg-[#1E293B] border border-emerald-500/60 text-white rounded-2xl p-4 shadow-2xl">
          <div className="flex items-center gap-2 mb-1">
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 animate-pulse" />
            <span className="text-sm font-bold">Huddle Started</span>
          </div>
          <p className="text-xs text-slate-300 mb-3">
            <span className="font-semibold text-white">{incomingHuddleInvite.started_by_name}</span>{' '}
            started a huddle in{' '}
            <span className="font-semibold text-white">#{incomingHuddleInvite.channel_name}</span>
          </p>
          <div className="flex items-center justify-end gap-2">
            <button
              onClick={() => setIncomingHuddleInvite(null)}
              className="px-3 py-1.5 bg-slate-700 hover:bg-slate-600 text-xs font-semibold rounded-lg cursor-pointer"
            >
              Dismiss
            </button>
            <button
              onClick={() => {
                const url = `${window.location.origin}/?huddle=${incomingHuddleInvite.channel_id}`;
                const win = window.open(url, '_blank');
                if (!win) {
                  joinHuddleByChannelId(incomingHuddleInvite.channel_id, workspaces);
                }
                setIncomingHuddleInvite(null);
              }}
              className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold rounded-lg cursor-pointer"
            >
              Join Now
            </button>
          </div>
        </div>
      )}
    </div>
      </header>

      <div className="flex flex-1 overflow-hidden relative">
      {mobileSidebarOpen && (
        <div
          className="fixed inset-0 bg-black/50 z-30 md:hidden"
          onClick={() => setMobileSidebarOpen(false)}
        />
      )}
      <div
        className={`fixed inset-y-11 left-0 z-40 flex transition-transform duration-200 md:static md:inset-auto md:translate-x-0 ${
          mobileSidebarOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
      {/* 1. Left Workspace & Nav Rail */}
      <WorkspaceRail
        workspaces={workspaces}
        currentWorkspace={currentWorkspace}
        currentUser={user}
        activeNav={activeNav}
        onSelectNav={(nav) => {
          setActiveNav(nav);
          if (nav === 'dms') {
            const firstDm = channels.find((c) => c.type === 'dm' || c.type === 'group_dm');
            if (firstDm) setSelectedChannel(firstDm);
            else setShowDMModal(true);
          }
        }}
        onSelectWorkspace={enterWorkspace}
        onOpenCreateWorkspace={() => setShowCreateWorkspace(true)}
        onOpenNotifications={() => setShowNotifications(true)}
        onOpenHub={() => setShowHub(true)}
        onOpenProfile={() => {
          setThreadMessage(null);
          if (user) setActiveProfileUser(user);
        }}
      />

      {/* 2. Channels & DMs Sidebar */}
      <ChannelsSidebar
        currentWorkspace={currentWorkspace}
        channels={channels}
        starredIds={starredIds}
        selectedChannelId={selectedChannel?.id || null}
        activeNav={activeNav}
        onSelectNav={setActiveNav}
        onSelectChannel={setSelectedChannel}
        currentUser={user}
        onlineCount={onlineCount}
        onOpenCreateChannel={() => setShowCreateChannel(true)}
        onOpenBrowseChannels={() => setShowBrowseChannels(true)}
        onOpenWorkspaceAdmin={() => setShowWorkspaceAdmin(true)}
        onOpenProfile={() => {
          setThreadMessage(null);
          if (user) setActiveProfileUser(user);
        }}
        onOpenSearch={() => setShowSearch(true)}
        onOpenNotifications={() => setShowNotifications(true)}
        onOpenHub={() => setShowHub(true)}
        onOpenDirectMessageModal={() => setShowDMModal(true)}
        onLogout={handleLogout}
      />

      {/* 3. Main Center View (Huddles / Directories / Channel Chat) */}
        {incomingHuddleInvite && (
        <div className="fixed top-14 right-4 z-[90] max-w-xs w-full bg-[#1E293B] border border-emerald-500/60 text-white rounded-2xl p-4 shadow-2xl">
          <div className="flex items-center gap-2 mb-1">
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 animate-pulse" />
            <span className="text-sm font-bold">Huddle Started</span>
          </div>
          <p className="text-xs text-slate-300 mb-3">
            <span className="font-semibold text-white">{incomingHuddleInvite.started_by_name}</span>{' '}
            started a huddle in{' '}
            <span className="font-semibold text-white">#{incomingHuddleInvite.channel_name}</span>
          </p>
          <div className="flex items-center justify-end gap-2">
            <button
              onClick={() => setIncomingHuddleInvite(null)}
              className="px-3 py-1.5 bg-slate-700 hover:bg-slate-600 text-xs font-semibold rounded-lg cursor-pointer"
            >
              Dismiss
            </button>
            <button
              onClick={() => {
                const url = `${window.location.origin}/?huddle=${incomingHuddleInvite.channel_id}`;
                const win = window.open(url, '_blank');
                if (!win) {
                  joinHuddleByChannelId(incomingHuddleInvite.channel_id, workspaces);
                }
                setIncomingHuddleInvite(null);
              }}
              className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold rounded-lg cursor-pointer"
            >
              Join Now
            </button>
          </div>
        </div>
      )}
    </div>

      {activeNav === 'huddles' ? (
        <HuddlesView
          channels={channels}
          members={membersList}
          currentUserId={user?.id}
          onStartHuddleInChannel={async (ch) => {
            setSelectedChannel(ch);
            setHuddleDefaultExpanded(true);
            const h = await apiRequest(`/channels/${ch.id}/huddle/start`, { method: 'POST' });
            setActiveHuddle(h);
          }}
          onOpenChannel={(ch) => {
            setSelectedChannel(ch);
            setActiveNav('home');
          }}
          onStartDM={async (targetUserId) => {
            if (!currentWorkspace) return;
            const ch = await apiRequest<Channel>(`/workspaces/${currentWorkspace.id}/dms`, {
              method: 'POST',
              body: JSON.stringify({ user_ids: [targetUserId] }),
            });
            if (!ch.dm_users || ch.dm_users.length === 0) {
              const target = membersList.find((m) => m.id === targetUserId);
              if (target) ch.dm_users = [{ id: target.id, full_name: target.full_name, avatar_url: target.avatar_url ?? null }];
            }
            setChannels((prev) => (prev.some((c) => c.id === ch.id) ? prev : [ch, ...prev]));
            setSelectedChannel(ch);
            setActiveNav('home');
          }}
        />
      ) : activeNav === 'directories' ? (
        <DirectoriesView
          members={membersList}
          channels={channels}
          currentUserId={user?.id}
          onStartDM={async (targetUserId) => {
            if (!currentWorkspace) return;
            const ch = await apiRequest<Channel>(`/workspaces/${currentWorkspace.id}/dms`, {
              method: 'POST',
              body: JSON.stringify({ user_ids: [targetUserId] }),
            });
            if (!ch.dm_users || ch.dm_users.length === 0) {
              const target = membersList.find((m) => m.id === targetUserId);
              if (target) ch.dm_users = [{ id: target.id, full_name: target.full_name, avatar_url: target.avatar_url ?? null }];
            }
            setChannels((prev) => (prev.some((c) => c.id === ch.id) ? prev : [ch, ...prev]));
            setSelectedChannel(ch);
            setActiveNav('home');
          }}
          onSelectChannel={(ch) => {
            setSelectedChannel(ch);
            setActiveNav('home');
          }}
          onViewProfile={(u) => setActiveProfileUser(u)}
        />
      ) : (
      <main className="flex-1 flex flex-col h-full overflow-hidden bg-[#F8FAFC] min-w-0">
        {selectedChannel ? (
          <>
            {/* Top Channel Bar */}
            <header className="h-14 border-b border-slate-200/80 px-6 flex items-center justify-between flex-shrink-0 bg-white shadow-sm z-10">
              <div>
                <h2 className="font-bold text-slate-900 text-sm flex items-center gap-2">
                  {selectedChannel.type === 'private' ? (
                    <Lock className="w-4 h-4 text-slate-500" />
                  ) : selectedChannel.type === 'dm' ? (
                    <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 inline-block mr-1"></span>
                  ) : (
                    <Hash className="w-4 h-4 text-slate-500" />
                  )}
                  <span>
                    {selectedChannel.type === 'dm' || selectedChannel.type === 'group_dm'
                      ? selectedChannel.dm_users?.map((u) => u.full_name).join(', ') || selectedChannel.name || 'Direct Message'
                      : selectedChannel.name}
                  </span>
                </h2>
                {selectedChannel.topic && (
                  <p className="text-xs text-slate-400 truncate max-w-lg mt-0.5">
                    {selectedChannel.topic}
                  </p>
                )}
                {incomingHuddleInvite && (
        <div className="fixed top-14 right-4 z-[90] max-w-xs w-full bg-[#1E293B] border border-emerald-500/60 text-white rounded-2xl p-4 shadow-2xl">
          <div className="flex items-center gap-2 mb-1">
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 animate-pulse" />
            <span className="text-sm font-bold">Huddle Started</span>
          </div>
          <p className="text-xs text-slate-300 mb-3">
            <span className="font-semibold text-white">{incomingHuddleInvite.started_by_name}</span>{' '}
            started a huddle in{' '}
            <span className="font-semibold text-white">#{incomingHuddleInvite.channel_name}</span>
          </p>
          <div className="flex items-center justify-end gap-2">
            <button
              onClick={() => setIncomingHuddleInvite(null)}
              className="px-3 py-1.5 bg-slate-700 hover:bg-slate-600 text-xs font-semibold rounded-lg cursor-pointer"
            >
              Dismiss
            </button>
            <button
              onClick={() => {
                const url = `${window.location.origin}/?huddle=${incomingHuddleInvite.channel_id}`;
                const win = window.open(url, '_blank');
                if (!win) {
                  joinHuddleByChannelId(incomingHuddleInvite.channel_id, workspaces);
                }
                setIncomingHuddleInvite(null);
              }}
              className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold rounded-lg cursor-pointer"
            >
              Join Now
            </button>
          </div>
        </div>
      )}
    </div>
              <div className="flex items-center gap-1">
                <button
                  onClick={handleToggleStar}
                  title={starredIds.includes(selectedChannel.id) ? 'Unstar Channel' : 'Star Channel'}
                  className={`p-2 rounded-lg transition-colors cursor-pointer ${
                    starredIds.includes(selectedChannel.id)
                      ? 'text-amber-500 bg-amber-50'
                      : 'text-slate-500 hover:text-amber-500 hover:bg-slate-100'
                  }`}
                >
                  <Star className="w-4 h-4" />
                </button>
                <button
                  onClick={handleToggleHuddle}
                  title={activeHuddle ? 'End Huddle' : 'Start Huddle'}
                  className={`p-2 rounded-lg transition-colors cursor-pointer flex items-center gap-1 text-xs font-semibold ${
                    activeHuddle
                      ? 'text-emerald-700 bg-emerald-50 border border-emerald-200'
                      : 'text-slate-500 hover:text-indigo-600 hover:bg-slate-100'
                  }`}
                >
                  <Headphones className="w-4 h-4" />
                  {activeHuddle && <span>Live</span>}
                </button>
                <button
                  onClick={() => setShowPolls(true)}
                  title="Channel Polls"
                  className="p-2 text-slate-500 hover:text-indigo-600 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer"
                >
                  <BarChart2 className="w-4 h-4" />
                </button>
                <button
                  onClick={() => setShowPins(true)}
                  title="View Pinned Messages"
                  className="p-2 text-slate-500 hover:text-indigo-600 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer"
                >
                  <Pin className="w-4 h-4" />
                </button>
                {incomingHuddleInvite && (
        <div className="fixed top-14 right-4 z-[90] max-w-xs w-full bg-[#1E293B] border border-emerald-500/60 text-white rounded-2xl p-4 shadow-2xl">
          <div className="flex items-center gap-2 mb-1">
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 animate-pulse" />
            <span className="text-sm font-bold">Huddle Started</span>
          </div>
          <p className="text-xs text-slate-300 mb-3">
            <span className="font-semibold text-white">{incomingHuddleInvite.started_by_name}</span>{' '}
            started a huddle in{' '}
            <span className="font-semibold text-white">#{incomingHuddleInvite.channel_name}</span>
          </p>
          <div className="flex items-center justify-end gap-2">
            <button
              onClick={() => setIncomingHuddleInvite(null)}
              className="px-3 py-1.5 bg-slate-700 hover:bg-slate-600 text-xs font-semibold rounded-lg cursor-pointer"
            >
              Dismiss
            </button>
            <button
              onClick={() => {
                const url = `${window.location.origin}/?huddle=${incomingHuddleInvite.channel_id}`;
                const win = window.open(url, '_blank');
                if (!win) {
                  joinHuddleByChannelId(incomingHuddleInvite.channel_id, workspaces);
                }
                setIncomingHuddleInvite(null);
              }}
              className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold rounded-lg cursor-pointer"
            >
              Join Now
            </button>
          </div>
        </div>
      )}
    </div>
            </header>

            {activeHuddle && (
              <div className="bg-emerald-600 text-white px-6 py-2 text-xs font-semibold flex items-center justify-between">
                <span className="flex items-center gap-2">
                  <Headphones className="w-4 h-4 animate-pulse" />
                  Huddle active in #{selectedChannel.name}
                </span>
                <button
                  onClick={handleToggleHuddle}
                  className="px-2.5 py-1 bg-white/20 hover:bg-white/30 rounded-md cursor-pointer"
                >
                  Leave Huddle
                </button>
                {incomingHuddleInvite && (
        <div className="fixed top-14 right-4 z-[90] max-w-xs w-full bg-[#1E293B] border border-emerald-500/60 text-white rounded-2xl p-4 shadow-2xl">
          <div className="flex items-center gap-2 mb-1">
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 animate-pulse" />
            <span className="text-sm font-bold">Huddle Started</span>
          </div>
          <p className="text-xs text-slate-300 mb-3">
            <span className="font-semibold text-white">{incomingHuddleInvite.started_by_name}</span>{' '}
            started a huddle in{' '}
            <span className="font-semibold text-white">#{incomingHuddleInvite.channel_name}</span>
          </p>
          <div className="flex items-center justify-end gap-2">
            <button
              onClick={() => setIncomingHuddleInvite(null)}
              className="px-3 py-1.5 bg-slate-700 hover:bg-slate-600 text-xs font-semibold rounded-lg cursor-pointer"
            >
              Dismiss
            </button>
            <button
              onClick={() => {
                const url = `${window.location.origin}/?huddle=${incomingHuddleInvite.channel_id}`;
                const win = window.open(url, '_blank');
                if (!win) {
                  joinHuddleByChannelId(incomingHuddleInvite.channel_id, workspaces);
                }
                setIncomingHuddleInvite(null);
              }}
              className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold rounded-lg cursor-pointer"
            >
              Join Now
            </button>
          </div>
        </div>
      )}
    </div>
            )}

            {/* Messages Feed */}
            <div className="flex-1 overflow-y-auto py-3">
              {messages.length === 0 ? (
                <div className="p-16 text-center text-slate-400">
                  <div className="inline-flex items-center justify-center w-12 h-12 rounded-2xl bg-indigo-50 text-indigo-600 mb-3 text-2xl font-bold shadow-sm">
                    💬
                    {incomingHuddleInvite && (
        <div className="fixed top-14 right-4 z-[90] max-w-xs w-full bg-[#1E293B] border border-emerald-500/60 text-white rounded-2xl p-4 shadow-2xl">
          <div className="flex items-center gap-2 mb-1">
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 animate-pulse" />
            <span className="text-sm font-bold">Huddle Started</span>
          </div>
          <p className="text-xs text-slate-300 mb-3">
            <span className="font-semibold text-white">{incomingHuddleInvite.started_by_name}</span>{' '}
            started a huddle in{' '}
            <span className="font-semibold text-white">#{incomingHuddleInvite.channel_name}</span>
          </p>
          <div className="flex items-center justify-end gap-2">
            <button
              onClick={() => setIncomingHuddleInvite(null)}
              className="px-3 py-1.5 bg-slate-700 hover:bg-slate-600 text-xs font-semibold rounded-lg cursor-pointer"
            >
              Dismiss
            </button>
            <button
              onClick={() => {
                const url = `${window.location.origin}/?huddle=${incomingHuddleInvite.channel_id}`;
                const win = window.open(url, '_blank');
                if (!win) {
                  joinHuddleByChannelId(incomingHuddleInvite.channel_id, workspaces);
                }
                setIncomingHuddleInvite(null);
              }}
              className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold rounded-lg cursor-pointer"
            >
              Join Now
            </button>
          </div>
        </div>
      )}
    </div>
                  <h4 className="font-bold text-slate-800 text-base">This is the start of #{selectedChannel.name}</h4>
                  <p className="text-xs text-slate-400 mt-1">Send a message or mention a teammate to collaborate!</p>
                  {incomingHuddleInvite && (
        <div className="fixed top-14 right-4 z-[90] max-w-xs w-full bg-[#1E293B] border border-emerald-500/60 text-white rounded-2xl p-4 shadow-2xl">
          <div className="flex items-center gap-2 mb-1">
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 animate-pulse" />
            <span className="text-sm font-bold">Huddle Started</span>
          </div>
          <p className="text-xs text-slate-300 mb-3">
            <span className="font-semibold text-white">{incomingHuddleInvite.started_by_name}</span>{' '}
            started a huddle in{' '}
            <span className="font-semibold text-white">#{incomingHuddleInvite.channel_name}</span>
          </p>
          <div className="flex items-center justify-end gap-2">
            <button
              onClick={() => setIncomingHuddleInvite(null)}
              className="px-3 py-1.5 bg-slate-700 hover:bg-slate-600 text-xs font-semibold rounded-lg cursor-pointer"
            >
              Dismiss
            </button>
            <button
              onClick={() => {
                const url = `${window.location.origin}/?huddle=${incomingHuddleInvite.channel_id}`;
                const win = window.open(url, '_blank');
                if (!win) {
                  joinHuddleByChannelId(incomingHuddleInvite.channel_id, workspaces);
                }
                setIncomingHuddleInvite(null);
              }}
              className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold rounded-lg cursor-pointer"
            >
              Join Now
            </button>
          </div>
        </div>
      )}
    </div>
              ) : (
                messages.map((m) => (
                  <MessageItem
                    key={m.id}
                    message={m}
                    currentUser={user}
                    usersMap={usersMap}
                    onOpenThread={(msg) => {
                      setActiveProfileUser(null);
                      setThreadMessage(msg);
                    }}
                    onViewProfile={(userId) => {
                      setThreadMessage(null);
                      if (userId === user?.id) {
                        setActiveProfileUser(user);
                      } else {
                        const found = membersList.find((mem) => mem.id === userId);
                        if (found) setActiveProfileUser(found);
                      }
                    }}
                    onAddReaction={handleAddReaction}
                    onRemoveReaction={handleRemoveReaction}
                    onPinMessage={handlePinMessage}
                    onSaveMessage={handleSaveMessage}
                    onDeleteMessage={handleDeleteMessage}
                    onEditMessage={handleEditMessage}
                  />
                ))
              )}
              <div ref={messagesEndRef} />
              {incomingHuddleInvite && (
        <div className="fixed top-14 right-4 z-[90] max-w-xs w-full bg-[#1E293B] border border-emerald-500/60 text-white rounded-2xl p-4 shadow-2xl">
          <div className="flex items-center gap-2 mb-1">
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 animate-pulse" />
            <span className="text-sm font-bold">Huddle Started</span>
          </div>
          <p className="text-xs text-slate-300 mb-3">
            <span className="font-semibold text-white">{incomingHuddleInvite.started_by_name}</span>{' '}
            started a huddle in{' '}
            <span className="font-semibold text-white">#{incomingHuddleInvite.channel_name}</span>
          </p>
          <div className="flex items-center justify-end gap-2">
            <button
              onClick={() => setIncomingHuddleInvite(null)}
              className="px-3 py-1.5 bg-slate-700 hover:bg-slate-600 text-xs font-semibold rounded-lg cursor-pointer"
            >
              Dismiss
            </button>
            <button
              onClick={() => {
                const url = `${window.location.origin}/?huddle=${incomingHuddleInvite.channel_id}`;
                const win = window.open(url, '_blank');
                if (!win) {
                  joinHuddleByChannelId(incomingHuddleInvite.channel_id, workspaces);
                }
                setIncomingHuddleInvite(null);
              }}
              className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold rounded-lg cursor-pointer"
            >
              Join Now
            </button>
          </div>
        </div>
      )}
    </div>

            {/* Typing Indicator */}
            {typingUsers.length > 0 && (
              <div className="px-6 py-1 text-xs text-slate-400 italic">
                {typingUsers.map((uid) => usersMap[uid] || 'Someone').join(', ')}{' '}
                {typingUsers.length === 1 ? 'is' : 'are'} typing...
                {incomingHuddleInvite && (
        <div className="fixed top-14 right-4 z-[90] max-w-xs w-full bg-[#1E293B] border border-emerald-500/60 text-white rounded-2xl p-4 shadow-2xl">
          <div className="flex items-center gap-2 mb-1">
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 animate-pulse" />
            <span className="text-sm font-bold">Huddle Started</span>
          </div>
          <p className="text-xs text-slate-300 mb-3">
            <span className="font-semibold text-white">{incomingHuddleInvite.started_by_name}</span>{' '}
            started a huddle in{' '}
            <span className="font-semibold text-white">#{incomingHuddleInvite.channel_name}</span>
          </p>
          <div className="flex items-center justify-end gap-2">
            <button
              onClick={() => setIncomingHuddleInvite(null)}
              className="px-3 py-1.5 bg-slate-700 hover:bg-slate-600 text-xs font-semibold rounded-lg cursor-pointer"
            >
              Dismiss
            </button>
            <button
              onClick={() => {
                const url = `${window.location.origin}/?huddle=${incomingHuddleInvite.channel_id}`;
                const win = window.open(url, '_blank');
                if (!win) {
                  joinHuddleByChannelId(incomingHuddleInvite.channel_id, workspaces);
                }
                setIncomingHuddleInvite(null);
              }}
              className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold rounded-lg cursor-pointer"
            >
              Join Now
            </button>
          </div>
        </div>
      )}
    </div>
            )}

            {/* Composer */}
            <MessageComposer
              workspaceId={currentWorkspace?.id}
              channelId={selectedChannel.id}
              channelName={selectedChannel.name || 'channel'}
              usersMap={usersMap}
              onSendMessage={handleSendMessage}
              onTyping={handleTyping}
            />
          </>
        ) : !currentWorkspace ? (
          <div className="flex-1 flex flex-col items-center justify-center p-8 text-center">
            <div className="w-16 h-16 rounded-2xl bg-indigo-50 text-indigo-600 flex items-center justify-center text-3xl font-bold mb-4 shadow-sm">
              🚀
              {incomingHuddleInvite && (
        <div className="fixed top-14 right-4 z-[90] max-w-xs w-full bg-[#1E293B] border border-emerald-500/60 text-white rounded-2xl p-4 shadow-2xl">
          <div className="flex items-center gap-2 mb-1">
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 animate-pulse" />
            <span className="text-sm font-bold">Huddle Started</span>
          </div>
          <p className="text-xs text-slate-300 mb-3">
            <span className="font-semibold text-white">{incomingHuddleInvite.started_by_name}</span>{' '}
            started a huddle in{' '}
            <span className="font-semibold text-white">#{incomingHuddleInvite.channel_name}</span>
          </p>
          <div className="flex items-center justify-end gap-2">
            <button
              onClick={() => setIncomingHuddleInvite(null)}
              className="px-3 py-1.5 bg-slate-700 hover:bg-slate-600 text-xs font-semibold rounded-lg cursor-pointer"
            >
              Dismiss
            </button>
            <button
              onClick={() => {
                const url = `${window.location.origin}/?huddle=${incomingHuddleInvite.channel_id}`;
                const win = window.open(url, '_blank');
                if (!win) {
                  joinHuddleByChannelId(incomingHuddleInvite.channel_id, workspaces);
                }
                setIncomingHuddleInvite(null);
              }}
              className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold rounded-lg cursor-pointer"
            >
              Join Now
            </button>
          </div>
        </div>
      )}
    </div>
            <h3 className="text-xl font-bold text-slate-900">Welcome, {user?.full_name}!</h3>
            <p className="text-sm text-slate-500 max-w-md mt-2">
              You don't belong to any workspace yet. Create a new workspace for your team (with #general and #random) or join an existing one.
            </p>
            <div className="mt-6 flex flex-wrap gap-3 justify-center">
              <button
                onClick={() => setShowCreateWorkspace(true)}
                className="px-5 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold rounded-xl shadow-sm transition-all cursor-pointer"
              >
                + Create Your First Workspace
              </button>
              {incomingHuddleInvite && (
        <div className="fixed top-14 right-4 z-[90] max-w-xs w-full bg-[#1E293B] border border-emerald-500/60 text-white rounded-2xl p-4 shadow-2xl">
          <div className="flex items-center gap-2 mb-1">
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 animate-pulse" />
            <span className="text-sm font-bold">Huddle Started</span>
          </div>
          <p className="text-xs text-slate-300 mb-3">
            <span className="font-semibold text-white">{incomingHuddleInvite.started_by_name}</span>{' '}
            started a huddle in{' '}
            <span className="font-semibold text-white">#{incomingHuddleInvite.channel_name}</span>
          </p>
          <div className="flex items-center justify-end gap-2">
            <button
              onClick={() => setIncomingHuddleInvite(null)}
              className="px-3 py-1.5 bg-slate-700 hover:bg-slate-600 text-xs font-semibold rounded-lg cursor-pointer"
            >
              Dismiss
            </button>
            <button
              onClick={() => {
                const url = `${window.location.origin}/?huddle=${incomingHuddleInvite.channel_id}`;
                const win = window.open(url, '_blank');
                if (!win) {
                  joinHuddleByChannelId(incomingHuddleInvite.channel_id, workspaces);
                }
                setIncomingHuddleInvite(null);
              }}
              className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold rounded-lg cursor-pointer"
            >
              Join Now
            </button>
          </div>
        </div>
      )}
    </div>
            {incomingHuddleInvite && (
        <div className="fixed top-14 right-4 z-[90] max-w-xs w-full bg-[#1E293B] border border-emerald-500/60 text-white rounded-2xl p-4 shadow-2xl">
          <div className="flex items-center gap-2 mb-1">
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 animate-pulse" />
            <span className="text-sm font-bold">Huddle Started</span>
          </div>
          <p className="text-xs text-slate-300 mb-3">
            <span className="font-semibold text-white">{incomingHuddleInvite.started_by_name}</span>{' '}
            started a huddle in{' '}
            <span className="font-semibold text-white">#{incomingHuddleInvite.channel_name}</span>
          </p>
          <div className="flex items-center justify-end gap-2">
            <button
              onClick={() => setIncomingHuddleInvite(null)}
              className="px-3 py-1.5 bg-slate-700 hover:bg-slate-600 text-xs font-semibold rounded-lg cursor-pointer"
            >
              Dismiss
            </button>
            <button
              onClick={() => {
                const url = `${window.location.origin}/?huddle=${incomingHuddleInvite.channel_id}`;
                const win = window.open(url, '_blank');
                if (!win) {
                  joinHuddleByChannelId(incomingHuddleInvite.channel_id, workspaces);
                }
                setIncomingHuddleInvite(null);
              }}
              className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold rounded-lg cursor-pointer"
            >
              Join Now
            </button>
          </div>
        </div>
      )}
    </div>
        ) : (
          <div className="flex-1 flex items-center justify-center text-slate-400 text-sm">
            Select a channel to start conversation
            {incomingHuddleInvite && (
        <div className="fixed top-14 right-4 z-[90] max-w-xs w-full bg-[#1E293B] border border-emerald-500/60 text-white rounded-2xl p-4 shadow-2xl">
          <div className="flex items-center gap-2 mb-1">
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 animate-pulse" />
            <span className="text-sm font-bold">Huddle Started</span>
          </div>
          <p className="text-xs text-slate-300 mb-3">
            <span className="font-semibold text-white">{incomingHuddleInvite.started_by_name}</span>{' '}
            started a huddle in{' '}
            <span className="font-semibold text-white">#{incomingHuddleInvite.channel_name}</span>
          </p>
          <div className="flex items-center justify-end gap-2">
            <button
              onClick={() => setIncomingHuddleInvite(null)}
              className="px-3 py-1.5 bg-slate-700 hover:bg-slate-600 text-xs font-semibold rounded-lg cursor-pointer"
            >
              Dismiss
            </button>
            <button
              onClick={() => {
                const url = `${window.location.origin}/?huddle=${incomingHuddleInvite.channel_id}`;
                const win = window.open(url, '_blank');
                if (!win) {
                  joinHuddleByChannelId(incomingHuddleInvite.channel_id, workspaces);
                }
                setIncomingHuddleInvite(null);
              }}
              className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold rounded-lg cursor-pointer"
            >
              Join Now
            </button>
          </div>
        </div>
      )}
    </div>
        )}
      </main>
      )}

      {/* 4. Slide-over Thread Panel */}
      {threadMessage && (
        <ThreadPanel
          parentMessage={threadMessage}
          currentUser={user}
          usersMap={usersMap}
          onClose={() => setThreadMessage(null)}
          onAddReaction={handleAddReaction}
          onRemoveReaction={handleRemoveReaction}
          onPinMessage={handlePinMessage}
          onDeleteMessage={handleDeleteMessage}
          onEditMessage={handleEditMessage}
        />
      )}

      {/* 4b. Slide-over Slack Profile Panel */}
      {activeProfileUser && (
        <ProfilePanel
          profileUser={activeProfileUser}
          isOwnProfile={activeProfileUser.id === user?.id}
          workspaces={workspaces}
          variant="drawer"
          onClose={() => setActiveProfileUser(null)}
          onUpdated={(updated) => {
            setUser(updated);
            setActiveProfileUser(updated);
          }}
          onStartDM={async (targetUserId) => {
            if (!currentWorkspace) return;
            const ch = await apiRequest<Channel>(`/workspaces/${currentWorkspace.id}/dms`, {
              method: 'POST',
              body: JSON.stringify({ user_ids: [targetUserId] }),
            });
            setChannels((prev) => (prev.some((c) => c.id === ch.id) ? prev : [ch, ...prev]));
            setSelectedChannel(ch);
            setActiveProfileUser(null);
          }}
          onLaunchWorkspace={(ws) => {
            setActiveProfileUser(null);
            enterWorkspace(ws);
          }}
          onLogout={() => {
            setActiveProfileUser(null);
            handleLogout();
          }}
        />
      )}

      {/* Modals */}
      {showAuthModal && (
        <AuthModal
          onSuccess={(u, t) => {
            setUser(u);
            setToken(t);
            setShowAuthModal(false);
            apiRequest<{ user: User; workspaces: Workspace[] }>('/auth/me').then((res) => {
              setWorkspaces(res.workspaces || []);
              if (res.workspaces?.length) setCurrentWorkspace(res.workspaces[0]);
            });
          }}
        />
      )}

      {showCreateChannel && currentWorkspace && currentWorkspace.role !== 'guest' && (
        <CreateChannelModal
          workspaceId={currentWorkspace.id}
          onClose={() => setShowCreateChannel(false)}
          onCreated={(ch) => {
            setChannels((prev) => [...prev, ch]);
            setSelectedChannel(ch);
          }}
        />
      )}

      {showCreateWorkspace && (
        <CreateWorkspaceModal
          onClose={() => setShowCreateWorkspace(false)}
          onCreated={(ws) => {
            setWorkspaces((prev) => [...prev, ws]);
            setCurrentWorkspace(ws);
          }}
        />
      )}

      {showSearch && currentWorkspace && (
        <SearchModal
          workspaceId={currentWorkspace.id}
          onClose={() => setShowSearch(false)}
        />
      )}

      {showNotifications && currentWorkspace && (
        <NotificationsModal
          workspaceId={currentWorkspace.id}
          onClose={() => setShowNotifications(false)}
        />
      )}

      {showDMModal && currentWorkspace && (
        <DirectMessageModal
          workspaceId={currentWorkspace.id}
          currentUserId={user?.id}
          onClose={() => setShowDMModal(false)}
          onOpened={(ch) => {
            setChannels((prev) => {
              const exists = prev.find((c) => c.id === ch.id);
              return exists ? prev : [ch, ...prev];
            });
            setSelectedChannel(ch);
          }}
        />
      )}

      {showBrowseChannels && currentWorkspace && (
        <BrowseChannelsModal
          workspaceId={currentWorkspace.id}
          onClose={() => setShowBrowseChannels(false)}
          onJoinedOrLeft={() => {
            apiRequest<Channel[]>(`/workspaces/${currentWorkspace.id}/channels`)
              .then((data) => setChannels(Array.isArray(data) ? data : []))
              .catch(() => { });
          }}
        />
      )}

      {showPins && selectedChannel && (
        <PinnedMessagesModal
          channelId={selectedChannel.id}
          channelName={selectedChannel.name || 'channel'}
          usersMap={usersMap}
          onClose={() => setShowPins(false)}
        />
      )}

      {showWorkspaceAdmin &&
        currentWorkspace &&
        (currentWorkspace.role === 'owner' || currentWorkspace.role === 'admin') && (
        <WorkspaceAdminModal
          workspaceId={currentWorkspace.id}
          channels={channels}
          onClose={() => setShowWorkspaceAdmin(false)}
        />
      )}

      {showHub && currentWorkspace && (
        <CollaborationHubModal
          workspaceId={currentWorkspace.id}
          usersMap={usersMap}
          onClose={() => setShowHub(false)}
        />
      )}

      {showPolls && selectedChannel && (
        <PollsModal
          channelId={selectedChannel.id}
          channelName={selectedChannel.name || 'channel'}
          onClose={() => setShowPolls(false)}
        />
      )}

      {activeHuddle && selectedChannel && (
        <HuddleWidget
          channel={selectedChannel}
          currentUser={user}
          members={membersList}
          socket={socketRef.current}
          defaultExpanded={huddleDefaultExpanded}
          onLeave={() => {
            setHuddleDefaultExpanded(false);
            handleToggleHuddle();
          }}
        />
      )}
        {incomingHuddleInvite && (
        <div className="fixed top-14 right-4 z-[90] max-w-xs w-full bg-[#1E293B] border border-emerald-500/60 text-white rounded-2xl p-4 shadow-2xl">
          <div className="flex items-center gap-2 mb-1">
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 animate-pulse" />
            <span className="text-sm font-bold">Huddle Started</span>
          </div>
          <p className="text-xs text-slate-300 mb-3">
            <span className="font-semibold text-white">{incomingHuddleInvite.started_by_name}</span>{' '}
            started a huddle in{' '}
            <span className="font-semibold text-white">#{incomingHuddleInvite.channel_name}</span>
          </p>
          <div className="flex items-center justify-end gap-2">
            <button
              onClick={() => setIncomingHuddleInvite(null)}
              className="px-3 py-1.5 bg-slate-700 hover:bg-slate-600 text-xs font-semibold rounded-lg cursor-pointer"
            >
              Dismiss
            </button>
            <button
              onClick={() => {
                const url = `${window.location.origin}/?huddle=${incomingHuddleInvite.channel_id}`;
                const win = window.open(url, '_blank');
                if (!win) {
                  joinHuddleByChannelId(incomingHuddleInvite.channel_id, workspaces);
                }
                setIncomingHuddleInvite(null);
              }}
              className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold rounded-lg cursor-pointer"
            >
              Join Now
            </button>
          </div>
        </div>
      )}
    </div>

      {/* Mobile Bottom Navigation Bar */}
      <nav className="md:hidden h-14 bg-[#1E293B] border-t border-slate-700/80 px-2 flex items-center justify-around flex-shrink-0 z-20">
        {[
          { id: 'home', label: 'Home', icon: Home },
          { id: 'dms', label: 'DMs', icon: MessageSquare },
          { id: 'huddles', label: 'Huddles', icon: Headphones },
          { id: 'directories', label: 'Directory', icon: Users },
        ].map((item) => {
          const Icon = item.icon;
          const active = activeNav === item.id;
          return (
            <button
              key={item.id}
              onClick={() => {
                setActiveNav(item.id as typeof activeNav);
                setMobileSidebarOpen(false);
              }}
              className={`flex flex-col items-center justify-center gap-0.5 px-3 py-1 rounded-xl transition-colors cursor-pointer ${
                active ? 'text-indigo-400 bg-indigo-500/10' : 'text-slate-400 hover:text-white'
              }`}
            >
              <Icon className="w-4 h-4" />
              <span className="text-[10px] font-semibold">{item.label}</span>
            </button>
          );
        })}
      </nav>

      {showAdminConsole &&
        currentWorkspace &&
        (currentWorkspace.role === 'owner' || currentWorkspace.role === 'admin') && (
        <AdminConsoleModal
          workspace={currentWorkspace}
          currentUser={user}
          onClose={() => setShowAdminConsole(false)}
          onWorkspaceUpdated={(ws) => {
            setCurrentWorkspace(ws);
            setWorkspaces((prev) => prev.map((w) => (w.id === ws.id ? ws : w)));
          }}
        />
      )}
      {instantMeetModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-[#1E293B] border border-slate-700/80 rounded-2xl shadow-2xl max-w-md w-full p-6 text-white">
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-2.5">
                <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 animate-pulse" />
                <h3 className="text-lg font-bold">Your meeting is ready</h3>
                {incomingHuddleInvite && (
        <div className="fixed top-14 right-4 z-[90] max-w-xs w-full bg-[#1E293B] border border-emerald-500/60 text-white rounded-2xl p-4 shadow-2xl">
          <div className="flex items-center gap-2 mb-1">
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 animate-pulse" />
            <span className="text-sm font-bold">Huddle Started</span>
          </div>
          <p className="text-xs text-slate-300 mb-3">
            <span className="font-semibold text-white">{incomingHuddleInvite.started_by_name}</span>{' '}
            started a huddle in{' '}
            <span className="font-semibold text-white">#{incomingHuddleInvite.channel_name}</span>
          </p>
          <div className="flex items-center justify-end gap-2">
            <button
              onClick={() => setIncomingHuddleInvite(null)}
              className="px-3 py-1.5 bg-slate-700 hover:bg-slate-600 text-xs font-semibold rounded-lg cursor-pointer"
            >
              Dismiss
            </button>
            <button
              onClick={() => {
                const url = `${window.location.origin}/?huddle=${incomingHuddleInvite.channel_id}`;
                const win = window.open(url, '_blank');
                if (!win) {
                  joinHuddleByChannelId(incomingHuddleInvite.channel_id, workspaces);
                }
                setIncomingHuddleInvite(null);
              }}
              className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold rounded-lg cursor-pointer"
            >
              Join Now
            </button>
          </div>
        </div>
      )}
    </div>
              <button
                onClick={() => setInstantMeetModal(null)}
                className="text-slate-400 hover:text-white text-sm px-2 py-1 rounded-lg hover:bg-slate-800 cursor-pointer"
              >
                ✕
              </button>
              {incomingHuddleInvite && (
        <div className="fixed top-14 right-4 z-[90] max-w-xs w-full bg-[#1E293B] border border-emerald-500/60 text-white rounded-2xl p-4 shadow-2xl">
          <div className="flex items-center gap-2 mb-1">
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 animate-pulse" />
            <span className="text-sm font-bold">Huddle Started</span>
          </div>
          <p className="text-xs text-slate-300 mb-3">
            <span className="font-semibold text-white">{incomingHuddleInvite.started_by_name}</span>{' '}
            started a huddle in{' '}
            <span className="font-semibold text-white">#{incomingHuddleInvite.channel_name}</span>
          </p>
          <div className="flex items-center justify-end gap-2">
            <button
              onClick={() => setIncomingHuddleInvite(null)}
              className="px-3 py-1.5 bg-slate-700 hover:bg-slate-600 text-xs font-semibold rounded-lg cursor-pointer"
            >
              Dismiss
            </button>
            <button
              onClick={() => {
                const url = `${window.location.origin}/?huddle=${incomingHuddleInvite.channel_id}`;
                const win = window.open(url, '_blank');
                if (!win) {
                  joinHuddleByChannelId(incomingHuddleInvite.channel_id, workspaces);
                }
                setIncomingHuddleInvite(null);
              }}
              className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold rounded-lg cursor-pointer"
            >
              Join Now
            </button>
          </div>
        </div>
      )}
    </div>
            <p className="text-sm text-slate-300 mb-4">
              Share this link with others you want in the{' '}
              <span className="font-semibold text-white">#{instantMeetModal.channelName}</span>{' '}
              meeting.
            </p>
            <div className="flex items-center gap-2 bg-slate-900/90 border border-slate-700 rounded-xl p-2.5 mb-5">
              <input
                type="text"
                readOnly
                value={instantMeetModal.link}
                className="bg-transparent text-xs text-slate-200 flex-1 outline-none select-all"
              />
              <button
                onClick={() => {
                  navigator.clipboard?.writeText(instantMeetModal.link);
                  setInstantMeetCopied(true);
                  setTimeout(() => setInstantMeetCopied(false), 2000);
                }}
                className="px-3 py-1.5 bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold rounded-lg transition-colors cursor-pointer flex-shrink-0"
              >
                {instantMeetCopied ? 'Copied!' : 'Copy Link'}
              </button>
              {incomingHuddleInvite && (
        <div className="fixed top-14 right-4 z-[90] max-w-xs w-full bg-[#1E293B] border border-emerald-500/60 text-white rounded-2xl p-4 shadow-2xl">
          <div className="flex items-center gap-2 mb-1">
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 animate-pulse" />
            <span className="text-sm font-bold">Huddle Started</span>
          </div>
          <p className="text-xs text-slate-300 mb-3">
            <span className="font-semibold text-white">{incomingHuddleInvite.started_by_name}</span>{' '}
            started a huddle in{' '}
            <span className="font-semibold text-white">#{incomingHuddleInvite.channel_name}</span>
          </p>
          <div className="flex items-center justify-end gap-2">
            <button
              onClick={() => setIncomingHuddleInvite(null)}
              className="px-3 py-1.5 bg-slate-700 hover:bg-slate-600 text-xs font-semibold rounded-lg cursor-pointer"
            >
              Dismiss
            </button>
            <button
              onClick={() => {
                const url = `${window.location.origin}/?huddle=${incomingHuddleInvite.channel_id}`;
                const win = window.open(url, '_blank');
                if (!win) {
                  joinHuddleByChannelId(incomingHuddleInvite.channel_id, workspaces);
                }
                setIncomingHuddleInvite(null);
              }}
              className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold rounded-lg cursor-pointer"
            >
              Join Now
            </button>
          </div>
        </div>
      )}
    </div>
            <div className="flex justify-end gap-2">
              <button
                onClick={() => setInstantMeetModal(null)}
                className="px-4 py-2 bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-semibold rounded-xl transition-colors cursor-pointer"
              >
                Open Meeting
              </button>
              {incomingHuddleInvite && (
        <div className="fixed top-14 right-4 z-[90] max-w-xs w-full bg-[#1E293B] border border-emerald-500/60 text-white rounded-2xl p-4 shadow-2xl">
          <div className="flex items-center gap-2 mb-1">
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 animate-pulse" />
            <span className="text-sm font-bold">Huddle Started</span>
          </div>
          <p className="text-xs text-slate-300 mb-3">
            <span className="font-semibold text-white">{incomingHuddleInvite.started_by_name}</span>{' '}
            started a huddle in{' '}
            <span className="font-semibold text-white">#{incomingHuddleInvite.channel_name}</span>
          </p>
          <div className="flex items-center justify-end gap-2">
            <button
              onClick={() => setIncomingHuddleInvite(null)}
              className="px-3 py-1.5 bg-slate-700 hover:bg-slate-600 text-xs font-semibold rounded-lg cursor-pointer"
            >
              Dismiss
            </button>
            <button
              onClick={() => {
                const url = `${window.location.origin}/?huddle=${incomingHuddleInvite.channel_id}`;
                const win = window.open(url, '_blank');
                if (!win) {
                  joinHuddleByChannelId(incomingHuddleInvite.channel_id, workspaces);
                }
                setIncomingHuddleInvite(null);
              }}
              className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold rounded-lg cursor-pointer"
            >
              Join Now
            </button>
          </div>
        </div>
      )}
    </div>
            {incomingHuddleInvite && (
        <div className="fixed top-14 right-4 z-[90] max-w-xs w-full bg-[#1E293B] border border-emerald-500/60 text-white rounded-2xl p-4 shadow-2xl">
          <div className="flex items-center gap-2 mb-1">
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 animate-pulse" />
            <span className="text-sm font-bold">Huddle Started</span>
          </div>
          <p className="text-xs text-slate-300 mb-3">
            <span className="font-semibold text-white">{incomingHuddleInvite.started_by_name}</span>{' '}
            started a huddle in{' '}
            <span className="font-semibold text-white">#{incomingHuddleInvite.channel_name}</span>
          </p>
          <div className="flex items-center justify-end gap-2">
            <button
              onClick={() => setIncomingHuddleInvite(null)}
              className="px-3 py-1.5 bg-slate-700 hover:bg-slate-600 text-xs font-semibold rounded-lg cursor-pointer"
            >
              Dismiss
            </button>
            <button
              onClick={() => {
                const url = `${window.location.origin}/?huddle=${incomingHuddleInvite.channel_id}`;
                const win = window.open(url, '_blank');
                if (!win) {
                  joinHuddleByChannelId(incomingHuddleInvite.channel_id, workspaces);
                }
                setIncomingHuddleInvite(null);
              }}
              className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold rounded-lg cursor-pointer"
            >
              Join Now
            </button>
          </div>
        </div>
      )}
    </div>
          {incomingHuddleInvite && (
        <div className="fixed top-14 right-4 z-[90] max-w-xs w-full bg-[#1E293B] border border-emerald-500/60 text-white rounded-2xl p-4 shadow-2xl">
          <div className="flex items-center gap-2 mb-1">
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 animate-pulse" />
            <span className="text-sm font-bold">Huddle Started</span>
          </div>
          <p className="text-xs text-slate-300 mb-3">
            <span className="font-semibold text-white">{incomingHuddleInvite.started_by_name}</span>{' '}
            started a huddle in{' '}
            <span className="font-semibold text-white">#{incomingHuddleInvite.channel_name}</span>
          </p>
          <div className="flex items-center justify-end gap-2">
            <button
              onClick={() => setIncomingHuddleInvite(null)}
              className="px-3 py-1.5 bg-slate-700 hover:bg-slate-600 text-xs font-semibold rounded-lg cursor-pointer"
            >
              Dismiss
            </button>
            <button
              onClick={() => {
                const url = `${window.location.origin}/?huddle=${incomingHuddleInvite.channel_id}`;
                const win = window.open(url, '_blank');
                if (!win) {
                  joinHuddleByChannelId(incomingHuddleInvite.channel_id, workspaces);
                }
                setIncomingHuddleInvite(null);
              }}
              className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold rounded-lg cursor-pointer"
            >
              Join Now
            </button>
          </div>
        </div>
      )}
    </div>
      )}
      {incomingHuddleInvite && (
        <div className="fixed top-14 right-4 z-[90] max-w-xs w-full bg-[#1E293B] border border-emerald-500/60 text-white rounded-2xl p-4 shadow-2xl">
          <div className="flex items-center gap-2 mb-1">
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 animate-pulse" />
            <span className="text-sm font-bold">Huddle Started</span>
          </div>
          <p className="text-xs text-slate-300 mb-3">
            <span className="font-semibold text-white">{incomingHuddleInvite.started_by_name}</span>{' '}
            started a huddle in{' '}
            <span className="font-semibold text-white">#{incomingHuddleInvite.channel_name}</span>
          </p>
          <div className="flex items-center justify-end gap-2">
            <button
              onClick={() => setIncomingHuddleInvite(null)}
              className="px-3 py-1.5 bg-slate-700 hover:bg-slate-600 text-xs font-semibold rounded-lg cursor-pointer"
            >
              Dismiss
            </button>
            <button
              onClick={() => {
                const url = `${window.location.origin}/?huddle=${incomingHuddleInvite.channel_id}`;
                const win = window.open(url, '_blank');
                if (!win) {
                  joinHuddleByChannelId(incomingHuddleInvite.channel_id, workspaces);
                }
                setIncomingHuddleInvite(null);
              }}
              className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold rounded-lg cursor-pointer"
            >
              Join Now
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
