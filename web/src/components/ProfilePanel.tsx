import React, { useState } from 'react';
import {
  X,
  Mail,
  Clock,
  Briefcase,
  Edit3,
  MessageSquare,
  Check,
  Smile,
  Shield,
  LogOut,
  ArrowRight,
} from 'lucide-react';
import { apiRequest } from '../api';
import { User, Workspace } from '../types';

interface ProfilePanelProps {
  profileUser: User;
  isOwnProfile: boolean;
  workspaces?: Workspace[];
  variant?: 'drawer' | 'modal';
  onClose: () => void;
  onUpdated?: (updated: User) => void;
  onStartDM?: (userId: string) => void;
  onLaunchWorkspace?: (ws: Workspace) => void;
  onLogout?: () => void;
}

const STATUS_PRESETS = [
  { emoji: '📅', text: 'In a meeting' },
  { emoji: '🚗', text: 'Commuting' },
  { emoji: '🤒', text: 'Out sick' },
  { emoji: '🌴', text: 'Vacationing' },
  { emoji: '💻', text: 'Working remotely' },
];

export const ProfilePanel: React.FC<ProfilePanelProps> = ({
  profileUser,
  isOwnProfile,
  workspaces = [],
  variant = 'drawer',
  onClose,
  onUpdated,
  onStartDM,
  onLaunchWorkspace,
  onLogout,
}) => {
  const [editing, setEditing] = useState(false);
  const [fullName, setFullName] = useState(profileUser.full_name || '');
  const [displayName, setDisplayName] = useState(profileUser.display_name || '');
  const [title, setTitle] = useState(profileUser.title || '');
  const [timezone, setTimezone] = useState(profileUser.timezone || 'Asia/Kolkata');
  const [avatarUrl, setAvatarUrl] = useState(profileUser.avatar_url || '');
  const [statusEmoji, setStatusEmoji] = useState(profileUser.status_emoji || '💻');
  const [statusText, setStatusText] = useState(profileUser.status_text || '');
  const [saving, setSaving] = useState(false);
  const [saveMsg, setSaveMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const localTime = (() => {
    try {
      return new Intl.DateTimeFormat('en-US', {
        timeZone: profileUser.timezone || 'Asia/Kolkata',
        hour: '2-digit',
        minute: '2-digit',
      }).format(new Date());
    } catch {
      return new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    }
  })();

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const updated = await apiRequest<User>('/auth/me', {
        method: 'PATCH',
        body: JSON.stringify({
          full_name: fullName.trim(),
          display_name: displayName.trim() || null,
          title: title.trim() || null,
          timezone: timezone.trim() || 'Asia/Kolkata',
          avatar_url: avatarUrl.trim() || null,
          status_emoji: statusEmoji.trim() || null,
          status_text: statusText.trim() || null,
        }),
      });
      onUpdated?.(updated);
      setEditing(false);
      setSaveMsg('Profile updated!');
      setTimeout(() => setSaveMsg(null), 2500);
    } catch (err: any) {
      setError(err.message || 'Failed to update profile');
    } finally {
      setSaving(false);
    }
  };

  const handleQuickStatus = async (emoji: string, text: string) => {
    setStatusEmoji(emoji);
    setStatusText(text);
    try {
      const updated = await apiRequest<User>('/auth/me', {
        method: 'PATCH',
        body: JSON.stringify({ status_emoji: emoji, status_text: text }),
      });
      onUpdated?.(updated);
      setSaveMsg('Status updated!');
      setTimeout(() => setSaveMsg(null), 2000);
    } catch (err) {
      console.error(err);
    }
  };

  const presenceColor =
    profileUser.presence === 'away'
      ? 'bg-amber-400'
      : profileUser.presence === 'offline'
      ? 'bg-slate-400'
      : 'bg-emerald-500';

  const presenceLabel =
    profileUser.presence === 'away'
      ? 'Away'
      : profileUser.presence === 'offline'
      ? 'Offline'
      : 'Active';

  const content = (
    <div className="flex flex-col h-full bg-white">
      {/* Header */}
      <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-200 flex-shrink-0">
        <h3 className="font-bold text-slate-900 text-base">
          {isOwnProfile ? 'Profile' : 'Member Profile'}
        </h3>
        <button
          onClick={onClose}
          title="Close Profile"
          className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {/* Scrollable Body */}
      <div className="flex-1 overflow-y-auto p-6 space-y-6">
        {saveMsg && (
          <div className="p-2.5 bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs font-semibold rounded-xl flex items-center gap-1.5">
            <Check className="w-4 h-4" /> {saveMsg}
          </div>
        )}

        {/* Avatar + Name Card */}
        <div className="flex flex-col items-center text-center">
          <div className="relative mb-4">
            {profileUser.avatar_url ? (
              <img
                src={profileUser.avatar_url}
                alt={profileUser.full_name}
                className="w-28 h-28 rounded-2xl object-cover shadow-md border border-slate-200"
              />
            ) : (
              <div className="w-28 h-28 rounded-2xl bg-gradient-to-br from-indigo-600 to-violet-600 text-white font-bold text-4xl flex items-center justify-center shadow-lg shadow-indigo-600/20">
                {profileUser.full_name?.charAt(0)?.toUpperCase() || 'U'}
              </div>
            )}
            <span
              className={`absolute -bottom-1 -right-1 w-5 h-5 rounded-full ${presenceColor} ring-4 ring-white`}
              title={presenceLabel}
            />
          </div>

          <h2 className="text-xl font-bold text-slate-900">{profileUser.full_name}</h2>
          {profileUser.display_name && (
            <p className="text-xs font-medium text-slate-500 mt-0.5">@{profileUser.display_name}</p>
          )}
          {profileUser.title && (
            <p className="text-sm text-slate-600 mt-1 flex items-center gap-1.5">
              <Briefcase className="w-3.5 h-3.5 text-slate-400" />
              <span>{profileUser.title}</span>
            </p>
          )}

          <div className="mt-2.5 inline-flex items-center gap-2 px-3 py-1 rounded-full bg-slate-100 text-xs font-medium text-slate-700">
            <span className={`w-2 h-2 rounded-full ${presenceColor}`} />
            <span>{presenceLabel}</span>
            {profileUser.status_text && (
              <span className="text-slate-500 border-l border-slate-300 pl-2">
                {profileUser.status_emoji || '💬'} {profileUser.status_text}
              </span>
            )}
          </div>

          {/* Action Buttons */}
          <div className="mt-5 flex flex-wrap items-center justify-center gap-2 w-full">
            {isOwnProfile ? (
              <button
                onClick={() => setEditing(!editing)}
                className="flex-1 min-w-[120px] px-4 py-2 bg-slate-900 hover:bg-indigo-600 text-white text-xs font-semibold rounded-xl flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
              >
                <Edit3 className="w-3.5 h-3.5" />
                <span>{editing ? 'Cancel Edit' : 'Edit Profile'}</span>
              </button>
            ) : (
              onStartDM && (
                <button
                  onClick={() => onStartDM(profileUser.id)}
                  className="flex-1 px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold rounded-xl flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                >
                  <MessageSquare className="w-3.5 h-3.5" />
                  <span>Message</span>
                </button>
              )
            )}
          </div>
        </div>

        {/* Inline Edit Form (Own Profile) */}
        {editing && isOwnProfile && (
          <form onSubmit={handleSave} className="space-y-3.5 bg-slate-50 p-4 rounded-2xl border border-slate-200">
            {error && (
              <div className="p-2.5 bg-rose-50 border border-rose-200 text-rose-600 text-xs rounded-lg">
                {error}
              </div>
            )}
            <div>
              <label className="block text-[11px] font-bold uppercase text-slate-500 mb-1">Full Name</label>
              <input
                type="text"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold uppercase text-slate-500 mb-1">Display Name</label>
              <input
                type="text"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="e.g. pranjal"
                className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold uppercase text-slate-500 mb-1">Title / Role</label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. Software Engineer"
                className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold uppercase text-slate-500 mb-1">Avatar Image URL</label>
              <input
                type="url"
                value={avatarUrl}
                onChange={(e) => setAvatarUrl(e.target.value)}
                placeholder="https://..."
                className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold uppercase text-slate-500 mb-1">Timezone</label>
              <input
                type="text"
                value={timezone}
                onChange={(e) => setTimezone(e.target.value)}
                placeholder="Asia/Kolkata"
                className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold uppercase text-slate-500 mb-1">Custom Status</label>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={statusEmoji}
                  onChange={(e) => setStatusEmoji(e.target.value)}
                  maxLength={4}
                  className="w-12 text-center px-2 py-2 bg-white border border-slate-200 rounded-xl text-xs"
                />
                <input
                  type="text"
                  value={statusText}
                  onChange={(e) => setStatusText(e.target.value)}
                  placeholder="What's your status?"
                  className="flex-1 px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs focus:outline-none"
                />
              </div>
            </div>
            <button
              type="submit"
              disabled={saving}
              className="w-full py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold rounded-xl transition-colors disabled:opacity-50 cursor-pointer"
            >
              {saving ? 'Saving...' : 'Save Changes'}
            </button>
          </form>
        )}

        {/* Quick Status Presets (Own Profile) */}
        {isOwnProfile && !editing && (
          <div className="border-t border-slate-100 pt-5">
            <h4 className="text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-2.5 flex items-center gap-1.5">
              <Smile className="w-3.5 h-3.5" /> Quick Status
            </h4>
            <div className="flex flex-wrap gap-1.5">
              {STATUS_PRESETS.map((p) => (
                <button
                  key={p.text}
                  onClick={() => handleQuickStatus(p.emoji, p.text)}
                  className="px-2.5 py-1.5 bg-slate-50 hover:bg-indigo-50 border border-slate-200 hover:border-indigo-200 rounded-lg text-xs text-slate-700 hover:text-indigo-700 transition-colors cursor-pointer"
                >
                  {p.emoji} {p.text}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Contact Information */}
        <div className="border-t border-slate-100 pt-5 space-y-3">
          <h4 className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
            Contact Information
          </h4>
          <div className="flex items-center gap-3 text-xs">
            <div className="w-8 h-8 rounded-lg bg-slate-100 text-slate-500 flex items-center justify-center">
              <Mail className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="text-[11px] text-slate-400">Email Address</div>
              <div className="font-medium text-indigo-600 truncate">{profileUser.email}</div>
            </div>
          </div>
          <div className="flex items-center gap-3 text-xs">
            <div className="w-8 h-8 rounded-lg bg-slate-100 text-slate-500 flex items-center justify-center">
              <Clock className="w-4 h-4" />
            </div>
            <div>
              <div className="text-[11px] text-slate-400">Local Time ({profileUser.timezone || 'Asia/Kolkata'})</div>
              <div className="font-medium text-slate-800">{localTime}</div>
            </div>
          </div>
          {profileUser.role && (
            <div className="flex items-center gap-3 text-xs">
              <div className="w-8 h-8 rounded-lg bg-slate-100 text-slate-500 flex items-center justify-center">
                <Shield className="w-4 h-4" />
              </div>
              <div>
                <div className="text-[11px] text-slate-400">Workspace Role</div>
                <div className="font-medium text-slate-800 capitalize">{profileUser.role}</div>
              </div>
            </div>
          )}
        </div>

        {/* Workspaces (when opened from Landing Page / Own Profile) */}
        {isOwnProfile && workspaces.length > 0 && onLaunchWorkspace && (
          <div className="border-t border-slate-100 pt-5 space-y-2.5">
            <h4 className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
              My Workspaces ({workspaces.length})
            </h4>
            <div className="space-y-1.5">
              {workspaces.map((ws) => (
                <button
                  key={ws.id}
                  onClick={() => onLaunchWorkspace(ws)}
                  className="w-full p-2.5 rounded-xl border border-slate-200 hover:border-indigo-300 hover:bg-indigo-50/40 flex items-center justify-between text-left transition-colors cursor-pointer"
                >
                  <div className="flex items-center gap-2.5">
                    <div className="w-8 h-8 rounded-lg bg-indigo-600 text-white font-bold text-xs flex items-center justify-center">
                      {ws.name.slice(0, 2).toUpperCase()}
                    </div>
                    <div>
                      <div className="text-xs font-bold text-slate-900">{ws.name}</div>
                      <div className="text-[11px] text-slate-500 capitalize">{ws.role || 'member'}</div>
                    </div>
                  </div>
                  <ArrowRight className="w-4 h-4 text-slate-400" />
                </button>
              ))}
            </div>
          </div>
        )}

        {isOwnProfile && onLogout && (
          <div className="border-t border-slate-100 pt-4">
            <button
              onClick={onLogout}
              className="w-full py-2.5 border border-rose-200 text-rose-600 hover:bg-rose-50 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" /> Sign Out
            </button>
          </div>
        )}
      </div>
    </div>
  );

  if (variant === 'modal') {
    return (
      <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4 z-50">
        <div className="bg-white rounded-2xl shadow-2xl max-w-md w-full max-h-[88vh] overflow-hidden border border-slate-200 flex flex-col">
          {content}
        </div>
      </div>
    );
  }

  return (
    <aside className="w-80 sm:w-96 border-l border-slate-200 bg-white flex flex-col h-full shadow-lg z-20 flex-shrink-0">
      {content}
    </aside>
  );
};
