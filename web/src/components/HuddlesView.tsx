import React from 'react';
import { Headphones, Hash, Video, Users, MessageSquare } from 'lucide-react';
import { Channel, User } from '../types';

interface HuddlesViewProps {
  channels: Channel[];
  members: User[];
  currentUserId?: string;
  onStartHuddleInChannel: (channel: Channel) => void;
  onOpenChannel: (channel: Channel) => void;
  onStartDM: (userId: string) => void;
}

export const HuddlesView: React.FC<HuddlesViewProps> = ({
  channels,
  members,
  currentUserId,
  onStartHuddleInChannel,
  onOpenChannel,
  onStartDM,
}) => {
  const otherMembers = members.filter((m) => m.id !== currentUserId);
  const publicChannels = channels.filter((c) => c.type === 'public' || c.type === 'private');

  return (
    <div className="flex-1 flex flex-col h-full overflow-y-auto bg-[#F8FAFC] text-slate-900">
      {/* Top Header */}
      <div className="h-14 border-b border-slate-200 bg-white px-6 flex items-center justify-between flex-shrink-0">
        <h2 className="font-bold text-base text-slate-900 flex items-center gap-2">
          <Headphones className="w-4 h-4 text-indigo-600" />
          <span>Huddles</span>
        </h2>
        {publicChannels[0] && (
          <button
            onClick={() => onStartHuddleInChannel(publicChannels[0])}
            className="px-3.5 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold rounded-lg transition-colors cursor-pointer"
          >
            + New Huddle
          </button>
        )}
      </div>

      <div className="p-6 space-y-8 max-w-6xl">
        {/* Light, Airy Indigo/Slate Huddle Hero */}
        <div className="rounded-2xl bg-gradient-to-br from-indigo-50 via-white to-violet-50 border border-indigo-200/70 p-8 flex flex-col md:flex-row items-center justify-between gap-8 shadow-sm">
          <div className="max-w-lg">
            <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-indigo-100/80 text-indigo-700 text-[11px] font-semibold mb-3">
              <Headphones className="w-3.5 h-3.5" />
              <span>Realtime Audio & Video</span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight">
              Instantly connect over audio or video
            </h1>
            <p className="text-sm text-slate-600 mt-2.5 leading-relaxed">
              Talk it out in real time on a huddle, with screen-sharing, expressive reactions,
              and a message thread that automatically saves for later reference.
            </p>
            <button
              onClick={() => publicChannels[0] && onStartHuddleInChannel(publicChannels[0])}
              className="mt-5 px-5 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold rounded-xl inline-flex items-center gap-2 shadow-md shadow-indigo-600/20 transition-all cursor-pointer"
            >
              <Headphones className="w-4 h-4" />
              <span>Start a Huddle</span>
            </button>
          </div>

          <div className="w-full md:w-72 h-40 rounded-2xl bg-white/90 backdrop-blur-md border border-indigo-100 p-4 flex flex-col justify-between shadow-md">
            <div className="flex items-center justify-between text-xs text-slate-700 font-semibold">
              <span># general</span>
              <span className="px-2 py-0.5 bg-emerald-50 text-emerald-700 border border-emerald-200 rounded-full text-[10px]">
                Live Audio
              </span>
            </div>
            <div className="flex items-center justify-center gap-3">
              {members.slice(0, 3).map((m) => (
                <div
                  key={m.id}
                  className="w-11 h-11 rounded-xl bg-gradient-to-br from-indigo-600 to-violet-600 flex items-center justify-center font-bold text-white text-sm shadow-sm"
                >
                  {m.full_name?.charAt(0) || 'U'}
                </div>
              ))}
            </div>
            <div className="flex items-center justify-center gap-2 text-[11px] text-slate-500">
              <Video className="w-3.5 h-3.5 text-indigo-500" />
              <span>Click Start a Huddle to begin</span>
            </div>
          </div>
        </div>

        {/* Direct Messages Quick Huddle Cards */}
        <div>
          <h3 className="text-sm font-bold text-slate-900 mb-1">
            Direct messages <span className="font-normal text-slate-500">— Talk privately 1:1 with someone</span>
          </h3>
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4 mt-4">
            {otherMembers.length === 0 ? (
              <div className="text-xs text-slate-500 col-span-full">
                Invite teammates to start 1:1 huddles and direct messages.
              </div>
            ) : (
              otherMembers.map((m) => {
                const isOnline = m.presence === 'active';
                return (
                  <button
                    key={m.id}
                    onClick={() => onStartDM(m.id)}
                    className="group rounded-2xl bg-white hover:bg-slate-50/80 border border-slate-200/90 hover:border-indigo-300 overflow-hidden text-left transition-all shadow-sm hover:shadow-md cursor-pointer"
                  >
                    <div className="h-24 bg-gradient-to-br from-indigo-50 via-slate-50 to-violet-50 border-b border-slate-100 flex items-center justify-center relative">
                      <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-indigo-600 to-violet-600 text-white font-bold text-lg flex items-center justify-center shadow-md shadow-indigo-600/20 group-hover:scale-105 transition-transform">
                        {m.full_name?.charAt(0) || 'U'}
                      </div>
                    </div>
                    <div className="p-4 flex items-center justify-between">
                      <div>
                        <div className="font-bold text-sm text-slate-900 flex items-center gap-1.5">
                          <span>{m.full_name}</span>
                          <span
                            className={`w-2 h-2 rounded-full ${
                              isOnline ? 'bg-emerald-500' : 'bg-slate-400'
                            }`}
                          />
                        </div>
                        <div className="text-xs text-slate-500 mt-0.5 capitalize">
                          {m.presence || 'offline'}
                        </div>
                      </div>
                      <MessageSquare className="w-4 h-4 text-slate-400 group-hover:text-indigo-600 transition-colors" />
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* Channels Quick List */}
        <div>
          <h3 className="text-sm font-bold text-slate-900 mb-3">
            Channels <span className="font-normal text-slate-500">— jump into a team room</span>
          </h3>
          <div className="bg-white rounded-2xl border border-slate-200/90 shadow-sm divide-y divide-slate-100 overflow-hidden">
            {publicChannels.map((ch) => (
              <button
                key={ch.id}
                onClick={() => onOpenChannel(ch)}
                className="w-full px-4 py-3 hover:bg-slate-50 flex items-center justify-between text-left transition-colors cursor-pointer"
              >
                <span className="flex items-center gap-2 text-sm font-semibold text-slate-800">
                  <Hash className="w-4 h-4 text-slate-400" />
                  {ch.name}
                </span>
                <span className="text-xs text-indigo-600 font-semibold">Open channel →</span>
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
