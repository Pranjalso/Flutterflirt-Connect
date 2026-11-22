import React, { useState } from 'react';
import { 
  Hash, 
  Lock, 
  Plus, 
  MessageSquare, 
  Search, 
  Bell, 
  Settings, 
  LogOut,
  ChevronDown,
  User as UserIcon,
  Smile
} from 'lucide-react';
import { Channel, User, Workspace } from '../types';

interface SidebarProps {
  currentWorkspace: Workspace | null;
  workspaces: Workspace[];
  onSelectWorkspace: (ws: Workspace) => void;
  channels: Channel[];
  selectedChannelId: string | null;
  onSelectChannel: (channel: Channel) => void;
  currentUser: User | null;
  onlineCount: number;
  onOpenCreateChannel: () => void;
  onOpenCreateWorkspace: () => void;
  onOpenSearch: () => void;
  onOpenNotifications: () => void;
  onOpenDirectMessageModal: () => void;
  onLogout: () => void;
}

export const Sidebar: React.FC<SidebarProps> = ({
  currentWorkspace,
  workspaces,
  onSelectWorkspace,
  channels,
  selectedChannelId,
  onSelectChannel,
  currentUser,
  onlineCount,
  onOpenCreateChannel,
  onOpenCreateWorkspace,
  onOpenSearch,
  onOpenNotifications,
  onOpenDirectMessageModal,
  onLogout,
}) => {
  const [showWsMenu, setShowWsMenu] = useState(false);

  const publicChannels = channels.filter((c) => c.type === 'public' || c.type === 'private');
  const dms = channels.filter((c) => c.type === 'dm' || c.type === 'group_dm');

  return (
    <aside className="w-64 bg-[#3F0E40] text-gray-300 flex flex-col h-full border-r border-[#522653] select-none">
      {/* Workspace Header */}
      <div className="relative border-b border-[#522653] p-3">
        <button
          onClick={() => setShowWsMenu(!showWsMenu)}
          className="w-full flex items-center justify-between p-2 rounded-lg hover:bg-[#350d36] transition-colors text-left"
        >
          <div className="flex-1 truncate">
            <h1 className="font-bold text-white text-base truncate flex items-center gap-1.5">
              <span>{currentWorkspace?.name || 'Select Workspace'}</span>
            </h1>
            <div className="flex items-center gap-2 text-xs text-green-400 mt-0.5">
              <span className="w-2 h-2 rounded-full bg-green-500 inline-block"></span>
              <span>{onlineCount} online</span>
            </div>
          </div>
          <ChevronDown className="w-4 h-4 text-gray-400 flex-shrink-0 ml-2" />
        </button>

        {/* Dropdown Menu */}
        {showWsMenu && (
          <div className="absolute top-16 left-3 right-3 bg-white text-gray-800 rounded-xl shadow-2xl border border-gray-100 py-2 z-50">
            <div className="px-3 py-1.5 text-xs font-semibold text-gray-400 uppercase tracking-wider">
              Switch Workspace
            </div>
            {workspaces.map((ws) => (
              <button
                key={ws.id}
                onClick={() => {
                  onSelectWorkspace(ws);
                  setShowWsMenu(false);
                }}
                className={`w-full text-left px-4 py-2 text-sm flex items-center justify-between hover:bg-gray-100 ${
                  ws.id === currentWorkspace?.id ? 'font-bold text-[#1164A3]' : ''
                }`}
              >
                <span className="truncate">{ws.name}</span>
                {ws.id === currentWorkspace?.id && <span className="text-xs">✓</span>}
              </button>
            ))}
            <div className="border-t border-gray-100 mt-1 pt-1">
              <button
                onClick={() => {
                  setShowWsMenu(false);
                  onOpenCreateWorkspace();
                }}
                className="w-full text-left px-4 py-2 text-sm text-[#1164A3] hover:bg-gray-50 flex items-center gap-2"
              >
                <Plus className="w-4 h-4" />
                <span>Create New Workspace</span>
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Quick Navigation Items */}
      <div className="p-2 space-y-0.5 border-b border-[#522653]/60 text-sm">
        <button
          onClick={onOpenSearch}
          className="w-full flex items-center gap-2.5 px-3 py-1.5 rounded-md hover:bg-[#350d36] text-gray-300 hover:text-white transition-colors"
        >
          <Search className="w-4 h-4 text-gray-400" />
          <span>Search History</span>
        </button>
        <button
          onClick={onOpenNotifications}
          className="w-full flex items-center gap-2.5 px-3 py-1.5 rounded-md hover:bg-[#350d36] text-gray-300 hover:text-white transition-colors"
        >
          <Bell className="w-4 h-4 text-gray-400" />
          <span>Activity & Mentions</span>
        </button>
      </div>

      {/* Channels & DMs List */}
      <div className="flex-1 overflow-y-auto p-2 space-y-4">
        {/* Channels Section */}
        <div>
          <div className="flex items-center justify-between px-2 mb-1 group">
            <span className="text-xs font-semibold text-gray-400 uppercase tracking-wider">
              Channels
            </span>
            <button
              onClick={onOpenCreateChannel}
              title="Add Channel"
              className="p-1 rounded hover:bg-[#522653] text-gray-400 hover:text-white"
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="space-y-0.5">
            {publicChannels.map((ch) => {
              const isSelected = ch.id === selectedChannelId;
              const hasUnread = (ch.unread || 0) > 0;
              return (
                <button
                  key={ch.id}
                  onClick={() => onSelectChannel(ch)}
                  className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-md text-sm transition-colors ${
                    isSelected
                      ? 'bg-[#1164A3] text-white font-medium'
                      : 'hover:bg-[#350d36] text-gray-300 hover:text-white'
                  }`}
                >
                  <div className="flex items-center gap-2 truncate">
                    {ch.type === 'private' ? (
                      <Lock className="w-3.5 h-3.5 text-gray-400 flex-shrink-0" />
                    ) : (
                      <Hash className="w-3.5 h-3.5 text-gray-400 flex-shrink-0" />
                    )}
                    <span className={`truncate ${hasUnread ? 'font-bold text-white' : ''}`}>
                      {ch.name}
                    </span>
                  </div>
                  {hasUnread && (
                    <span className="bg-[#ECB22E] text-black text-[10px] font-bold px-1.5 py-0.2 rounded-full">
                      {ch.unread}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* Direct Messages Section */}
        <div>
          <div className="flex items-center justify-between px-2 mb-1 group">
            <span className="text-xs font-semibold text-gray-400 uppercase tracking-wider">
              Direct Messages
            </span>
            <button
              onClick={onOpenDirectMessageModal}
              title="New DM"
              className="p-1 rounded hover:bg-[#522653] text-gray-400 hover:text-white"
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
                  className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-md text-sm transition-colors ${
                    isSelected
                      ? 'bg-[#1164A3] text-white font-medium'
                      : 'hover:bg-[#350d36] text-gray-300 hover:text-white'
                  }`}
                >
                  <div className="flex items-center gap-2 truncate">
                    <span className="w-2 h-2 rounded-full bg-green-500 inline-block flex-shrink-0"></span>
                    <span className={`truncate ${hasUnread ? 'font-bold text-white' : ''}`}>
                      {names}
                    </span>
                  </div>
                  {hasUnread && (
                    <span className="bg-[#ECB22E] text-black text-[10px] font-bold px-1.5 py-0.2 rounded-full">
                      {dm.unread}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* User Footer Card */}
      <div className="p-3 bg-[#350d36] border-t border-[#522653] flex items-center justify-between">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="relative">
            <div className="w-8 h-8 rounded-lg bg-purple-400 text-purple-900 font-bold flex items-center justify-center text-sm">
              {currentUser?.full_name?.charAt(0) || 'U'}
            </div>
            <span className="absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-green-500 ring-2 ring-[#350d36]"></span>
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-xs font-semibold text-white truncate">{currentUser?.full_name}</p>
            <p className="text-[11px] text-gray-400 truncate">
              {currentUser?.status_text || currentUser?.role || 'Online'}
            </p>
          </div>
        </div>
        <button
          onClick={onLogout}
          title="Sign Out"
          className="p-1.5 text-gray-400 hover:text-red-400 rounded-md hover:bg-black/20 transition-colors"
        >
          <LogOut className="w-4 h-4" />
        </button>
      </div>
    </aside>
  );
};
