import React, { useState } from 'react';
import { Users, Hash, Search, MessageSquare, Lock } from 'lucide-react';
import { Channel, User } from '../types';

interface DirectoriesViewProps {
  members: User[];
  channels: Channel[];
  currentUserId?: string;
  onStartDM: (userId: string) => void;
  onSelectChannel: (channel: Channel) => void;
  onViewProfile: (user: User) => void;
}

export const DirectoriesView: React.FC<DirectoriesViewProps> = ({
  members,
  channels,
  currentUserId,
  onStartDM,
  onSelectChannel,
  onViewProfile,
}) => {
  const [tab, setTab] = useState<'people' | 'channels'>('people');
  const [filter, setFilter] = useState('');

  const filteredMembers = members.filter(
    (m) =>
      m.full_name.toLowerCase().includes(filter.toLowerCase()) ||
      m.email.toLowerCase().includes(filter.toLowerCase())
  );

  const filteredChannels = channels.filter(
    (c) => (c.type === 'public' || c.type === 'private') && (c.name || '').toLowerCase().includes(filter.toLowerCase())
  );

  return (
    <div className="flex-1 flex flex-col h-full overflow-y-auto bg-white">
      <div className="h-14 border-b border-slate-200 px-6 flex items-center justify-between flex-shrink-0">
        <div className="flex items-center gap-4">
          <h2 className="font-bold text-slate-900 text-base flex items-center gap-2">
            <Users className="w-4 h-4 text-indigo-600" />
            <span>Directories</span>
          </h2>
          <div className="flex gap-1 bg-slate-100 p-1 rounded-lg">
            <button
              onClick={() => setTab('people')}
              className={`px-3 py-1 rounded-md text-xs font-semibold cursor-pointer ${
                tab === 'people' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500'
              }`}
            >
              People ({members.length})
            </button>
            <button
              onClick={() => setTab('channels')}
              className={`px-3 py-1 rounded-md text-xs font-semibold cursor-pointer ${
                tab === 'channels' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500'
              }`}
            >
              Channels ({channels.filter((c) => c.type === 'public' || c.type === 'private').length})
            </button>
          </div>
        </div>
      </div>

      <div className="p-6 max-w-5xl space-y-5">
        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-2.5" />
          <input
            type="text"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            placeholder={tab === 'people' ? 'Search members by name or email...' : 'Filter channels...'}
            className="w-full pl-10 pr-4 py-2 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
          />
        </div>

        {tab === 'people' ? (
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {filteredMembers.map((m) => (
              <div
                key={m.id}
                className="p-4 border border-slate-200 rounded-2xl hover:border-indigo-300 transition-colors flex flex-col justify-between gap-4"
              >
                <div className="flex items-center gap-3 cursor-pointer" onClick={() => onViewProfile(m)}>
                  <div className="relative">
                    <div className="w-11 h-11 rounded-xl bg-indigo-600 text-white font-bold flex items-center justify-center text-base">
                      {m.full_name?.charAt(0) || 'U'}
                    </div>
                    <span
                      className={`absolute -bottom-0.5 -right-0.5 w-3 h-3 rounded-full ring-2 ring-white ${
                        m.presence === 'active' ? 'bg-emerald-500' : 'bg-slate-400'
                      }`}
                    />
                  </div>
                  <div className="min-w-0">
                    <div className="font-bold text-sm text-slate-900 truncate">{m.full_name}</div>
                    <div className="text-xs text-slate-500 truncate">{m.title || m.role || 'Member'}</div>
                  </div>
                </div>
                <div className="flex gap-2">
                  <button
                    onClick={() => onViewProfile(m)}
                    className="flex-1 py-1.5 border border-slate-200 hover:bg-slate-50 rounded-lg text-xs font-semibold text-slate-700 cursor-pointer"
                  >
                    View Profile
                  </button>
                  {m.id !== currentUserId && (
                    <button
                      onClick={() => onStartDM(m.id)}
                      className="flex-1 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-xs font-semibold flex items-center justify-center gap-1 cursor-pointer"
                    >
                      <MessageSquare className="w-3.5 h-3.5" /> Message
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="divide-y divide-slate-100 border border-slate-200 rounded-2xl overflow-hidden">
            {filteredChannels.map((ch) => (
              <button
                key={ch.id}
                onClick={() => onSelectChannel(ch)}
                className="w-full p-4 hover:bg-slate-50 flex items-center justify-between text-left cursor-pointer"
              >
                <div>
                  <div className="font-bold text-sm text-slate-900 flex items-center gap-1.5">
                    {ch.type === 'private' ? (
                      <Lock className="w-4 h-4 text-slate-400" />
                    ) : (
                      <Hash className="w-4 h-4 text-slate-400" />
                    )}
                    <span>{ch.name}</span>
                  </div>
                  {ch.topic && <p className="text-xs text-slate-500 mt-0.5">{ch.topic}</p>}
                </div>
                <span className="text-xs font-semibold text-indigo-600">Open →</span>
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
