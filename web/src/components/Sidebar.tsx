import React from 'react';
import { 
  Hash, 
  Lock, 
  Plus, 
  Search, 
  Bell, 
  LogOut,
  ChevronDown,
  Layers,
  AtSign,
  MessageSquare,
  Zap
} from 'lucide-react';
import { Channel, User, Workspace } from '../types';

interface WorkspaceRailProps {
  workspaces: Workspace[];
  currentWorkspace: Workspace | null;
  onSelectWorkspace: (ws: Workspace) => void;
  onOpenCreateWorkspace: () => void;
}

export const WorkspaceRail: React.FC<WorkspaceRailProps> = ({
  workspaces,
  currentWorkspace,
  onSelectWorkspace,
  onOpenCreateWorkspace,
}) => {
  return (
    <div className="w-[68px] bg-[#0B0F19] flex flex-col items-center py-3 border-r border-slate-800/80 flex-shrink-0 select-none z-30">
      {/* Workspace Icons */}
      <div className="flex-1 space-y-3 overflow-y-auto w-full px-2.5 flex flex-col items-center">
        {workspaces.map((ws) => {
          const isActive = ws.id === currentWorkspace?.id;
          const initials = ws.name.slice(0, 2).toUpperCase();

          return (
            <div key={ws.id} className="relative group flex items-center justify-center">
              {/* Active indicator bar */}
              <div
                className={`absolute left-[-10px] w-1.5 bg-white rounded-r-full transition-all duration-200 ${
                  isActive ? 'h-9' : 'h-2 scale-0 group-hover:scale-100'
                }`}
              />
              <button
                onClick={() => onSelectWorkspace(ws)}
                title={ws.name}
                className={`w-11 h-11 rounded-2xl flex items-center justify-center font-bold text-sm tracking-wider transition-all duration-200 shadow-sm ${
                  isActive
                    ? 'bg-gradient-to-br from-indigo-500 to-indigo-700 text-white rounded-xl shadow-indigo-500/25 ring-2 ring-indigo-400/50'
                    : 'bg-slate-800 text-slate-300 hover:bg-slate-700 hover:text-white hover:rounded-xl'
                }`}
              >
                {initials}
              </button>
            </div>
          );
        })}

        {/* Add Workspace Button */}
        <button
          onClick={onOpenCreateWorkspace}
          title="Add a Workspace"
          className="w-11 h-11 rounded-2xl bg-slate-800/60 hover:bg-slate-800 text-slate-400 hover:text-white flex items-center justify-center transition-all duration-200 hover:rounded-xl border border-dashed border-slate-700"
        >
          <Plus className="w-5 h-5" />
        </button>
      </div>

      <div className="pt-2">
        <div className="w-9 h-9 rounded-xl bg-indigo-500/10 border border-indigo-500/20 flex items-center justify-center text-indigo-400">
          <Zap className="w-4 h-4" />
        </div>
      </div>
    </div>
  );
};

interface ChannelsSidebarProps {
  currentWorkspace: Workspace | null;
  channels: Channel[];
  selectedChannelId: string | null;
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
  selectedChannelId,
  onSelectChannel,
  currentUser,
  onlineCount,
  onOpenCreateChannel,
  onOpenBrowseChannels,
  onOpenWorkspaceAdmin,
  onOpenProfile,
  onOpenSearch,
  onOpenNotifications,
  onOpenHub,
  onOpenDirectMessageModal,
  onLogout,
}) => {
  const publicChannels = channels.filter((c) => c.type === 'public' || c.type === 'private');
  const dms = channels.filter((c) => c.type === 'dm' || c.type === 'group_dm');

  return (
    <aside className="w-64 bg-[#111827] text-slate-300 flex flex-col h-full border-r border-slate-800 flex-shrink-0 select-none">
      {/* Workspace Header */}
      <div className="h-14 border-b border-slate-800 px-4 flex items-center justify-between">
        <div className="min-w-0">
          <h1 className="font-bold text-white text-sm truncate flex items-center gap-1.5">
            <span>{currentWorkspace?.name || 'Workspace'}</span>
          </h1>
          <div className="flex items-center gap-1.5 text-[11px] text-emerald-400 mt-0.5">
            <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse"></span>
            <span>{onlineCount} active now</span>
          </div>
        </div>
        <button
          onClick={onOpenWorkspaceAdmin}
          title="Workspace Settings, Invites & Webhooks"
          className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer"
        >
          <Layers className="w-4 h-4" />
        </button>
      </div>

      {/* Navigation Quick Links */}
      <div className="p-2 space-y-0.5 border-b border-slate-800/80 text-xs">
        <button
          onClick={onOpenSearch}
          className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
        >
          <Search className="w-4 h-4 text-slate-400" />
          <span className="font-medium">Search Everything</span>
          <span className="ml-auto text-[10px] text-slate-500 bg-slate-800 px-1.5 py-0.5 rounded border border-slate-700">⌘K</span>
        </button>
        <button
          onClick={onOpenNotifications}
          className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer"
        >
          <Bell className="w-4 h-4 text-slate-400" />
          <span className="font-medium">Mentions & Reactions</span>
        </button>
        <button
          onClick={onOpenHub}
          className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer"
        >
          <Layers className="w-4 h-4 text-slate-400" />
          <span className="font-medium">Canvas, Tasks & Hub</span>
        </button>
      </div>

      {/* Channels & DMs Tree */}
      <div className="flex-1 overflow-y-auto px-2 py-3 space-y-4">
        {/* Channels */}
        <div>
          <div className="flex items-center justify-between px-2 mb-1.5 group">
            <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">
              Channels
            </span>
            <div className="flex items-center gap-0.5">
              <button
                onClick={onOpenBrowseChannels}
                title="Browse Public Channels"
                className="px-1.5 py-0.5 rounded text-[10px] font-semibold text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
              >
                Browse
              </button>
              <button
                onClick={onOpenCreateChannel}
                title="Create Channel"
                className="p-1 rounded-md text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
              >
                <Plus className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          <div className="space-y-0.5">
            {publicChannels.map((ch) => {
              const isSelected = ch.id === selectedChannelId;
              const hasUnread = (ch.unread || 0) > 0;
              return (
                <button
                  key={ch.id}
                  onClick={() => onSelectChannel(ch)}
                  className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-xs font-medium transition-all ${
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
          </div>
        </div>

        {/* Direct Messages */}
        <div>
          <div className="flex items-center justify-between px-2 mb-1.5 group">
            <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">
              Direct Messages
            </span>
            <button
              onClick={onOpenDirectMessageModal}
              title="New DM"
              className="p-1 rounded-md text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="space-y-0.5">
            {dms.map((dm) => {
              const isSelected = dm.id === selectedChannelId;
              const names = dm.dm_users?.map((u) => u.full_name).join(', ') || 'Direct Message';
              const hasUnread = (dm.unread || 0) > 0;

              return (
                <button
                  key={dm.id}
                  onClick={() => onSelectChannel(dm)}
                  className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-xs font-medium transition-all ${
                    isSelected
                      ? 'bg-indigo-600 text-white shadow-sm'
                      : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                  }`}
                >
                  <div className="flex items-center gap-2 truncate">
                    <span className="w-2 h-2 rounded-full bg-emerald-500 inline-block flex-shrink-0"></span>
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
      </div>

      {/* Profile & Logout Card */}
      <div className="p-3 bg-slate-900 border-t border-slate-800 flex items-center justify-between">
        <button
          onClick={onOpenProfile}
          title="Edit Profile & Status"
          className="flex items-center gap-2.5 min-w-0 text-left hover:bg-slate-800/70 p-1 rounded-lg transition-colors flex-1 cursor-pointer"
        >
          <div className="relative">
            <div className="w-8 h-8 rounded-xl bg-gradient-to-tr from-indigo-600 to-indigo-400 text-white font-bold flex items-center justify-center text-xs shadow-inner">
              {currentUser?.full_name?.charAt(0) || 'U'}
            </div>
            <span className="absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-emerald-500 ring-2 ring-slate-900"></span>
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-xs font-bold text-white truncate">{currentUser?.full_name}</p>
            <p className="text-[11px] text-slate-400 truncate">
              {currentUser?.status_emoji ? `${currentUser.status_emoji} ` : ''}
              {currentUser?.status_text || currentUser?.role || 'Online'}
            </p>
          </div>
        </button>
        <button
          onClick={onLogout}
          title="Sign Out"
          className="p-1.5 text-slate-400 hover:text-rose-400 rounded-lg hover:bg-slate-800 transition-colors cursor-pointer"
        >
          <LogOut className="w-4 h-4" />
        </button>
      </div>
    </aside>
  );
};
