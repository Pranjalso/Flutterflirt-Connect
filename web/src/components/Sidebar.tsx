import React, { useState } from 'react';
import {
  Hash,
  Lock,
  Plus,
  Search,
  Bell,
  LogOut,
  Layers,
  MessageSquare,
  Home,
  Headphones,
  Users,
  Star,
  FolderOpen,
  UserPlus,
  Settings,
} from 'lucide-react';
import { Channel, User, Workspace } from '../types';

interface WorkspaceRailProps {
  workspaces: Workspace[];
  currentWorkspace: Workspace | null;
  currentUser: User | null;
  activeNav: 'home' | 'dms' | 'huddles' | 'directories';
  onSelectNav: (nav: 'home' | 'dms' | 'huddles' | 'directories') => void;
  onSelectWorkspace: (ws: Workspace) => void;
  onOpenCreateWorkspace: () => void;
  onOpenNotifications: () => void;
  onOpenHub: () => void;
  onOpenProfile: () => void;
}

export const WorkspaceRail: React.FC<WorkspaceRailProps> = ({
  workspaces,
  currentWorkspace,
  currentUser,
  activeNav,
  onSelectNav,
  onSelectWorkspace,
  onOpenCreateWorkspace,
  onOpenNotifications,
  onOpenHub,
  onOpenProfile,
}) => {
  const [showWsPopover, setShowWsPopover] = useState(false);

  return (
    <div className="w-[72px] bg-[#0B0F19] flex flex-col items-center py-3 border-r border-slate-800 flex-shrink-0 select-none z-30 relative">
      {/* Top Active Workspace Icon */}
      <div className="relative mb-4">
        <button
          onClick={() => setShowWsPopover(!showWsPopover)}
          title={currentWorkspace?.name || 'Workspaces'}
          className="w-10 h-10 rounded-xl bg-gradient-to-br from-indigo-500 to-indigo-700 text-white font-bold text-sm flex items-center justify-center shadow-lg ring-2 ring-indigo-400/40 hover:ring-indigo-400 transition-all cursor-pointer"
        >
          {currentWorkspace?.name?.slice(0, 2).toUpperCase() || 'FF'}
        </button>

        {showWsPopover && (
          <div className="absolute left-14 top-0 w-56 bg-slate-900 border border-slate-700 rounded-xl shadow-2xl py-2 z-50 text-white">
            <div className="px-3 py-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">
              Switch Workspace
            </div>
            {workspaces.map((ws) => (
              <button
                key={ws.id}
                onClick={() => {
                  onSelectWorkspace(ws);
                  setShowWsPopover(false);
                }}
                className={`w-full px-3 py-2 text-left text-xs flex items-center justify-between hover:bg-white/10 cursor-pointer ${
                  ws.id === currentWorkspace?.id ? 'font-bold text-indigo-300' : 'text-slate-200'
                }`}
              >
                <span className="truncate">{ws.name}</span>
                {ws.id === currentWorkspace?.id && <span>✓</span>}
              </button>
            ))}
            <div className="border-t border-white/10 mt-1 pt-1">
              <button
                onClick={() => {
                  setShowWsPopover(false);
                  onOpenCreateWorkspace();
                }}
                className="w-full px-3 py-2 text-left text-xs text-indigo-300 hover:bg-white/10 flex items-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" /> Create Workspace
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Primary Slack Vertical Nav Icons */}
      <div className="flex-1 flex flex-col items-center gap-3 w-full px-1.5">
        <button
          onClick={() => onSelectNav('home')}
          className="w-full flex flex-col items-center gap-1 group cursor-pointer"
        >
          <div
            className={`w-9 h-9 rounded-xl flex items-center justify-center transition-colors ${
              activeNav === 'home' ? 'bg-white/20 text-white' : 'text-slate-300 group-hover:bg-white/10'
            }`}
          >
            <Home className="w-4 h-4" />
          </div>
          <span className="text-[10px] font-medium text-slate-300">Home</span>
        </button>

        <button
          onClick={() => onSelectNav('dms')}
          className="w-full flex flex-col items-center gap-1 group cursor-pointer"
        >
          <div
            className={`w-9 h-9 rounded-xl flex items-center justify-center transition-colors ${
              activeNav === 'dms' ? 'bg-white/20 text-white' : 'text-slate-300 group-hover:bg-white/10'
            }`}
          >
            <MessageSquare className="w-4 h-4" />
          </div>
          <span className="text-[10px] font-medium text-slate-300">DMs</span>
        </button>

        <button
          onClick={onOpenNotifications}
          className="w-full flex flex-col items-center gap-1 group cursor-pointer"
        >
          <div className="w-9 h-9 rounded-xl flex items-center justify-center text-slate-300 group-hover:bg-white/10 transition-colors">
            <Bell className="w-4 h-4" />
          </div>
          <span className="text-[10px] font-medium text-slate-300">Activity</span>
        </button>

        <button
          onClick={() => onSelectNav('directories')}
          className="w-full flex flex-col items-center gap-1 group cursor-pointer"
        >
          <div
            className={`w-9 h-9 rounded-xl flex items-center justify-center transition-colors ${
              activeNav === 'directories' ? 'bg-white/20 text-white' : 'text-slate-300 group-hover:bg-white/10'
            }`}
          >
            <Users className="w-4 h-4" />
          </div>
          <span className="text-[10px] font-medium text-slate-300">People</span>
        </button>

        <button
          onClick={onOpenHub}
          className="w-full flex flex-col items-center gap-1 group cursor-pointer"
        >
          <div className="w-9 h-9 rounded-xl flex items-center justify-center text-slate-300 group-hover:bg-white/10 transition-colors">
            <FolderOpen className="w-4 h-4" />
          </div>
          <span className="text-[10px] font-medium text-slate-300">Hub</span>
        </button>
      </div>

      {/* Bottom Add + User Avatar */}
      <div className="flex flex-col items-center gap-3 pt-2">
        <button
          onClick={onOpenCreateWorkspace}
          title="Add a Workspace"
          className="w-9 h-9 rounded-full bg-white/10 hover:bg-white/20 text-slate-200 flex items-center justify-center transition-colors cursor-pointer"
        >
          <Plus className="w-4 h-4" />
        </button>

        <button
          onClick={onOpenProfile}
          title="Your Profile"
          className="relative cursor-pointer"
        >
          <div className="w-9 h-9 rounded-xl bg-gradient-to-tr from-indigo-500 to-violet-500 text-white font-bold flex items-center justify-center text-xs shadow">
            {currentUser?.full_name?.charAt(0)?.toUpperCase() || 'U'}
          </div>
          <span className="absolute -bottom-0.5 -right-0.5 w-3 h-3 rounded-full bg-emerald-500 ring-2 ring-[#0B0F19]" />
        </button>
      </div>
    </div>
  );
};

interface ChannelsSidebarProps {
  currentWorkspace: Workspace | null;
  channels: Channel[];
  starredIds: string[];
  selectedChannelId: string | null;
  activeNav: 'home' | 'dms' | 'huddles' | 'directories';
  onSelectNav: (nav: 'home' | 'dms' | 'huddles' | 'directories') => void;
  onSelectChannel: (channel: Channel) => void;
  currentUser: User | null;
  onlineCount: number;
  onOpenCreateChannel: () => void;
  onOpenBrowseChannels: () => void;
  onOpenWorkspaceAdmin: () => void;
  onOpenProfile: () => void;
  onOpenSearch: () => void;
  onOpenNotifications: () => void;
  onOpenHub: () => void;
  onOpenDirectMessageModal: () => void;
  onLogout: () => void;
}

export const ChannelsSidebar: React.FC<ChannelsSidebarProps> = ({
  currentWorkspace,
  channels,
  starredIds,
  selectedChannelId,
  activeNav,
  onSelectNav,
  onSelectChannel,
  currentUser,
  onlineCount,
  onOpenCreateChannel,
  onOpenBrowseChannels,
  onOpenWorkspaceAdmin,
  onOpenProfile,
  onOpenDirectMessageModal,
  onLogout,
}) => {
  const [filter, setFilter] = useState('');

  const matchFilter = (c: Channel) => {
    if (!filter.trim()) return true;
    const q = filter.toLowerCase();
    if (c.name?.toLowerCase().includes(q)) return true;
    if (c.dm_users?.some((u) => u.full_name.toLowerCase().includes(q))) return true;
    return false;
  };

  const starredChannels = channels.filter((c) => starredIds.includes(c.id) && matchFilter(c));
  const publicChannels = channels.filter(
    (c) => (c.type === 'public' || c.type === 'private') && matchFilter(c)
  );
  const dms = channels.filter((c) => (c.type === 'dm' || c.type === 'group_dm') && matchFilter(c));

  return (
    <aside className="w-64 bg-[#111827] text-slate-300 flex flex-col h-full border-r border-slate-800 flex-shrink-0 select-none">
      {/* Workspace Header */}
      <div className="h-12 border-b border-slate-800 px-4 flex items-center justify-between">
        <div className="min-w-0">
          <h1 className="font-bold text-white text-sm truncate">
            {currentWorkspace?.name || 'Workspace'}
          </h1>
          <div className="flex items-center gap-1.5 text-[10px] text-emerald-400">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
            <span>{onlineCount} active now</span>
          </div>
        </div>
        <div className="flex items-center gap-1">
          <button
            onClick={onOpenWorkspaceAdmin}
            title="Invite People & Workspace Settings"
            className="p-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
          >
            <UserPlus className="w-4 h-4" />
          </button>
          <button
            onClick={onOpenDirectMessageModal}
            title="New Message"
            className="p-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
          >
            <MessageSquare className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Find a conversation filter */}
      <div className="px-3 pt-3 pb-2">
        <div className="relative flex items-center">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5" />
          <input
            type="text"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            placeholder="Find a conversation..."
            className="w-full pl-8 pr-3 py-1.5 bg-white/10 border border-white/10 rounded-lg text-xs text-white placeholder-slate-400 focus:outline-none focus:bg-white/15"
          />
        </div>
      </div>

      {/* Quick Slack Views: Huddles & Directories */}
      <div className="px-2 pb-2 space-y-0.5 border-b border-slate-800 text-xs">
        <button
          onClick={() => onSelectNav('huddles')}
          className={`w-full flex items-center gap-2.5 px-3 py-1.5 rounded-lg transition-colors cursor-pointer ${
            activeNav === 'huddles'
              ? 'bg-indigo-600 text-white font-semibold'
              : 'text-slate-300 hover:bg-slate-800 hover:text-white'
          }`}
        >
          <Headphones className="w-4 h-4" />
          <span>Huddles</span>
        </button>
        <button
          onClick={() => onSelectNav('directories')}
          className={`w-full flex items-center gap-2.5 px-3 py-1.5 rounded-lg transition-colors cursor-pointer ${
            activeNav === 'directories'
              ? 'bg-indigo-600 text-white font-semibold'
              : 'text-slate-300 hover:bg-slate-800 hover:text-white'
          }`}
        >
          <Users className="w-4 h-4" />
          <span>Directories</span>
        </button>
      </div>

      {/* Starred, Channels & DMs Tree */}
      <div className="flex-1 overflow-y-auto px-2 py-3 space-y-4">
        {/* Starred Section */}
        {starredChannels.length > 0 && (
          <div>
            <div className="px-2 mb-1 text-[11px] font-bold text-slate-400 uppercase tracking-wider flex items-center gap-1">
              <Star className="w-3 h-3 text-amber-400" />
              <span>Starred</span>
            </div>
            <div className="space-y-0.5">
              {starredChannels.map((ch) => (
                <button
                  key={`star-${ch.id}`}
                  onClick={() => {
                    onSelectNav('home');
                    onSelectChannel(ch);
                  }}
                  className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-xs font-medium transition-all cursor-pointer ${
                    ch.id === selectedChannelId && activeNav === 'home'
                      ? 'bg-indigo-600 text-white'
                      : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                  }`}
                >
                  <span className="flex items-center gap-2 truncate">
                    <Hash className="w-3.5 h-3.5 text-slate-400 flex-shrink-0" />
                    <span className="truncate">{ch.name}</span>
                  </span>
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Channels */}
        <div>
          <div className="flex items-center justify-between px-2 mb-1.5">
            <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">
              Channels
            </span>
            <div className="flex items-center gap-0.5">
              <button
                onClick={onOpenBrowseChannels}
                title="Browse Public Channels"
                className="px-1.5 py-0.5 rounded text-[10px] font-semibold text-slate-300 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
              >
                Browse
              </button>
              <button
                onClick={onOpenCreateChannel}
                title="Create Channel"
                className="p-1 rounded-md text-slate-300 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          <div className="space-y-0.5">
            {publicChannels.map((ch) => {
              const isSelected = ch.id === selectedChannelId && activeNav === 'home';
              const hasUnread = (ch.unread || 0) > 0;
              return (
                <button
                  key={ch.id}
                  onClick={() => {
                    onSelectNav('home');
                    onSelectChannel(ch);
                  }}
                  className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-xs font-medium transition-all cursor-pointer ${
                    isSelected
                      ? 'bg-indigo-600 text-white shadow-sm'
                      : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                  }`}
                >
                  <div className="flex items-center gap-2 truncate">
                    {ch.type === 'private' ? (
                      <Lock className="w-3.5 h-3.5 text-slate-400 flex-shrink-0" />
                    ) : (
                      <Hash className="w-3.5 h-3.5 text-slate-400 flex-shrink-0" />
                    )}
                    <span className={`truncate ${hasUnread ? 'font-bold text-white' : ''}`}>
                      {ch.name}
                    </span>
                  </div>
                  {hasUnread && (
                    <span className="bg-rose-500 text-white text-[10px] font-bold px-1.5 py-0.2 rounded-full">
                      {ch.unread}
                    </span>
                  )}
                </button>
              );
            })}
            <button
              onClick={onOpenCreateChannel}
              className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-xs text-slate-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add channels</span>
            </button>
          </div>
        </div>

        {/* Direct Messages */}
        <div>
          <div className="flex items-center justify-between px-2 mb-1.5">
            <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">
              Direct messages
            </span>
            <button
              onClick={onOpenDirectMessageModal}
              title="New DM"
              className="p-1 rounded-md text-slate-300 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="space-y-0.5">
            {dms.map((dm) => {
              const isSelected = dm.id === selectedChannelId && activeNav === 'home';
              const names = dm.dm_users?.map((u) => u.full_name).join(', ') || 'Direct Message';
              const hasUnread = (dm.unread || 0) > 0;

              return (
                <button
                  key={dm.id}
                  onClick={() => {
                    onSelectNav('home');
                    onSelectChannel(dm);
                  }}
                  className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-xs font-medium transition-all cursor-pointer ${
                    isSelected
                      ? 'bg-indigo-600 text-white shadow-sm'
                      : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                  }`}
                >
                  <div className="flex items-center gap-2 truncate">
                    <span className="w-2 h-2 rounded-full bg-emerald-500 inline-block flex-shrink-0" />
                    <span className={`truncate ${hasUnread ? 'font-bold text-white' : ''}`}>
                      {names}
                    </span>
                  </div>
                  {hasUnread && (
                    <span className="bg-rose-500 text-white text-[10px] font-bold px-1.5 py-0.2 rounded-full">
                      {dm.unread}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* Apps & Invite Link */}
        <div className="pt-1 border-t border-white/10 space-y-0.5">
          <button
            onClick={onOpenWorkspaceAdmin}
            className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-xs text-slate-300 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
          >
            <Settings className="w-3.5 h-3.5 text-slate-400" />
            <span>Apps & Invites</span>
          </button>
        </div>
      </div>

      {/* Profile & Logout Footer */}
      <div className="p-2.5 bg-slate-900 border-t border-slate-800 flex items-center justify-between">
        <button
          onClick={onOpenProfile}
          title="Edit Profile & Status"
          className="flex items-center gap-2.5 min-w-0 text-left hover:bg-slate-800/70 p-1 rounded-lg transition-colors flex-1 cursor-pointer"
        >
          <div className="relative">
            <div className="w-8 h-8 rounded-lg bg-gradient-to-tr from-indigo-500 to-violet-500 text-white font-bold flex items-center justify-center text-xs">
              {currentUser?.full_name?.charAt(0) || 'U'}
            </div>
            <span className="absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-emerald-500 ring-2 ring-slate-900" />
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-xs font-bold text-white truncate">{currentUser?.full_name}</p>
            <p className="text-[10px] text-slate-400 truncate">
              {currentUser?.status_emoji ? `${currentUser.status_emoji} ` : ''}
              {currentUser?.status_text || currentUser?.role || 'Active'}
            </p>
          </div>
        </button>
        <button
          onClick={onLogout}
          title="Sign Out"
          className="p-1.5 text-slate-400 hover:text-rose-400 rounded-lg hover:bg-white/10 transition-colors cursor-pointer"
        >
          <LogOut className="w-4 h-4" />
        </button>
      </div>
    </aside>
  );
};
