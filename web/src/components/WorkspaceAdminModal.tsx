import React, { useEffect, useState } from 'react';
import { X, UserPlus, Webhook, Copy, Check } from 'lucide-react';
import { apiRequest } from '../api';
import { Channel } from '../types';

interface WorkspaceAdminModalProps {
  workspaceId: string;
  channels: Channel[];
  onClose: () => void;
}

export const WorkspaceAdminModal: React.FC<WorkspaceAdminModalProps> = ({
  workspaceId,
  channels,
  onClose,
}) => {
  const [tab, setTab] = useState<'invites' | 'webhooks'>('invites');
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteRole, setInviteRole] = useState<'member' | 'admin' | 'guest'>('member');
  const [inviteToken, setInviteToken] = useState<string | null>(null);
  const [inviteError, setInviteError] = useState('');
  const [inviteLoading, setInviteLoading] = useState(false);
  const [copied, setCopied] = useState(false);

  const [webhooks, setWebhooks] = useState<any[]>([]);
  const [hookName, setHookName] = useState('');
  const [hookChannelId, setHookChannelId] = useState(channels[0]?.id || '');
  const [createdHookUrl, setCreatedHookUrl] = useState<string | null>(null);

  useEffect(() => {
    if (tab === 'webhooks') {
      apiRequest<any[]>(`/workspaces/${workspaceId}/webhooks`)
        .then((data) => setWebhooks(Array.isArray(data) ? data : []))
        .catch(() => {});
    }
  }, [tab, workspaceId]);

  const handleCreateInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    setInviteError('');
    setInviteLoading(true);
    try {
      const res = await apiRequest<{ token: string }>(`/workspaces/${workspaceId}/invites`, {
        method: 'POST',
        body: JSON.stringify({
          email: inviteEmail.trim() || undefined,
          role: inviteRole,
        }),
      });
      if (!res?.token) {
        setInviteError('Invite token was not returned by server.');
      } else {
        setInviteToken(res.token);
      }
    } catch (err: any) {
      console.error(err);
      setInviteError(err?.message || 'Failed to generate invite token (Admin/Owner permission required).');
    } finally {
      setInviteLoading(false);
    }
  };

  const handleCreateWebhook = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!hookChannelId || !hookName.trim()) return;
    try {
      const res = await apiRequest<{ url: string }>(`/channels/${hookChannelId}/webhooks`, {
        method: 'POST',
        body: JSON.stringify({ name: hookName }),
      });
      setCreatedHookUrl(res.url);
      setHookName('');
      const list = await apiRequest<any[]>(`/workspaces/${workspaceId}/webhooks`);
      setWebhooks(Array.isArray(list) ? list : []);
    } catch (err) {
      console.error(err);
    }
  };

  return (
    <div className="fixed inset-0 bg-black/60 flex items-center justify-center p-4 z-50">
      <div className="bg-white rounded-2xl shadow-2xl max-w-lg w-full overflow-hidden border border-slate-200">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200">
          <h3 className="font-bold text-slate-900 text-base">Workspace Settings & Integrations</h3>
          <button onClick={onClose} className="p-1 text-slate-400 hover:text-slate-600 rounded-lg">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex border-b border-slate-100 bg-slate-50 px-4 pt-2 gap-4">
          <button
            onClick={() => setTab('invites')}
            className={`pb-2.5 text-xs font-semibold flex items-center gap-1.5 border-b-2 transition-colors ${
              tab === 'invites'
                ? 'border-indigo-600 text-indigo-600'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            <UserPlus className="w-4 h-4" /> Invite People
          </button>
          <button
            onClick={() => setTab('webhooks')}
            className={`pb-2.5 text-xs font-semibold flex items-center gap-1.5 border-b-2 transition-colors ${
              tab === 'webhooks'
                ? 'border-indigo-600 text-indigo-600'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            <Webhook className="w-4 h-4" /> Incoming Webhooks
          </button>
        </div>

        <div className="p-6">
          {tab === 'invites' ? (
            <form onSubmit={handleCreateInvite} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-600 uppercase mb-1">
                  Email (optional)
                </label>
                <input
                  type="email"
                  value={inviteEmail}
                  onChange={(e) => setInviteEmail(e.target.value)}
                  placeholder="teammate@company.com"
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 uppercase mb-1">
                  Role
                </label>
                <select
                  value={inviteRole}
                  onChange={(e) => setInviteRole(e.target.value as any)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl text-sm bg-white"
                >
                  <option value="member">Member</option>
                  <option value="admin">Admin</option>
                  <option value="guest">Guest</option>
                </select>
              </div>
              <button
                type="submit"
                disabled={inviteLoading}
                className="w-full py-2.5 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white rounded-xl text-sm font-semibold cursor-pointer"
              >
                {inviteLoading ? 'Generating...' : 'Generate Invite Token'}
              </button>

              {inviteError && (
                <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl text-xs text-rose-700 font-medium">
                  {inviteError}
                </div>
              )}

              {inviteToken && (
                <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-xl text-xs space-y-2">
                  <div className="font-semibold text-emerald-800">Shareable Invite Link (valid 7 days):</div>
                  <div className="flex items-center justify-between gap-2 bg-white p-2 rounded-lg border border-emerald-200 font-mono text-[11px] break-all">
                    <span>{`${window.location.origin}/invite/${inviteToken}`}</span>
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard.writeText(`${window.location.origin}/invite/${inviteToken}`);
                        setCopied(true);
                        setTimeout(() => setCopied(false), 2000);
                      }}
                      className="text-indigo-600 hover:text-indigo-800 flex-shrink-0 cursor-pointer"
                    >
                      {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                    </button>
                  </div>
                </div>
              )}
            </form>
          ) : (
            <div className="space-y-4">
              <form onSubmit={handleCreateWebhook} className="space-y-3">
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="text"
                    required
                    value={hookName}
                    onChange={(e) => setHookName(e.target.value)}
                    placeholder="Webhook name (e.g. CI Bot)"
                    className="px-3 py-2 border border-slate-200 rounded-xl text-sm"
                  />
                  <select
                    value={hookChannelId}
                    onChange={(e) => setHookChannelId(e.target.value)}
                    className="px-3 py-2 border border-slate-200 rounded-xl text-sm bg-white"
                  >
                    {channels.filter((c) => c.name).map((c) => (
                      <option key={c.id} value={c.id}>
                        #{c.name}
                      </option>
                    ))}
                  </select>
                </div>
                <button
                  type="submit"
                  className="w-full py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-sm font-semibold"
                >
                  Create Incoming Webhook
                </button>
              </form>

              {createdHookUrl && (
                <div className="p-3 bg-indigo-50 border border-indigo-200 rounded-xl text-xs">
                  <div className="font-semibold text-indigo-800 mb-1">Webhook Endpoint (shown once):</div>
                  <code className="block bg-white p-2 rounded border border-indigo-200 text-[11px] break-all">
                    POST {createdHookUrl}
                  </code>
                </div>
              )}

              <div className="divide-y divide-slate-100 max-h-40 overflow-y-auto">
                {webhooks.map((w) => (
                  <div key={w.id} className="py-2 flex items-center justify-between text-xs">
                    <span className="font-semibold text-slate-800">{w.name}</span>
                    <span className="text-slate-500">#{w.channel_name}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
