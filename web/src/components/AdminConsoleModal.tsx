import React, { useEffect, useState } from 'react';
import {
  Shield,
  BarChart3,
  Users,
  Mail,
  Hash,
  Settings,
  FileText,
  X,
  Trash2,
  Archive,
  RotateCcw,
} from 'lucide-react';
import { apiRequest } from '../api';
import { User, Workspace } from '../types';

interface AdminConsoleModalProps {
  workspace: Workspace;
  currentUser: User | null;
  onClose: () => void;
  onWorkspaceUpdated?: (ws: Workspace) => void;
}

type AdminTab = 'overview' | 'members' | 'invites' | 'channels' | 'settings' | 'audit';

export const AdminConsoleModal: React.FC<AdminConsoleModalProps> = ({
  workspace,
  currentUser,
  onClose,
  onWorkspaceUpdated,
}) => {
  const [tab, setTab] = useState<AdminTab>('overview');
  const [analytics, setAnalytics] = useState<any>(null);
  const [members, setMembers] = useState<any[]>([]);
  const [invites, setInvites] = useState<any[]>([]);
  const [channels, setChannels] = useState<any[]>([]);
  const [auditLogs, setAuditLogs] = useState<any[]>([]);
  const [wsName, setWsName] = useState(workspace.name);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadTab = async (t: AdminTab) => {
    setErrorMsg(null);
    try {
      if (t === 'overview') {
        const data = await apiRequest(`/workspaces/${workspace.id}/analytics`);
        setAnalytics(data);
      } else if (t === 'members') {
        const data = await apiRequest<any[]>(`/workspaces/${workspace.id}/members`);
        setMembers(data || []);
      } else if (t === 'invites') {
        const data = await apiRequest<any[]>(`/workspaces/${workspace.id}/invites`);
        setInvites(data || []);
      } else if (t === 'channels') {
        const data = await apiRequest<any[]>(`/workspaces/${workspace.id}/admin/channels`);
        setChannels(data || []);
      } else if (t === 'audit') {
        const data = await apiRequest<any[]>(`/workspaces/${workspace.id}/audit-logs`);
        setAuditLogs(data || []);
      }
    } catch (err: any) {
      setErrorMsg(err?.message || 'Admin access required');
    }
  };

  useEffect(() => {
    loadTab(tab);
  }, [tab, workspace.id]);

  const navItems: { id: AdminTab; label: string; icon: React.ReactNode }[] = [
    { id: 'overview', label: 'Overview', icon: <BarChart3 className="w-4 h-4" /> },
    { id: 'members', label: 'Members', icon: <Users className="w-4 h-4" /> },
    { id: 'invites', label: 'Pending Invites', icon: <Mail className="w-4 h-4" /> },
    { id: 'channels', label: 'Channels', icon: <Hash className="w-4 h-4" /> },
    { id: 'settings', label: 'Workspace Settings', icon: <Settings className="w-4 h-4" /> },
    { id: 'audit', label: 'Audit Logs', icon: <FileText className="w-4 h-4" /> },
  ];

  return (
    <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-2 sm:p-6">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-5xl h-[85vh] flex flex-col overflow-hidden border border-slate-200">
        {/* Top Header */}
        <div className="px-6 py-4 bg-[#1E293B] text-white flex items-center justify-between flex-shrink-0">
          <div className="flex items-center gap-2.5">
            <Shield className="w-5 h-5 text-indigo-400" />
            <div>
              <h2 className="font-bold text-sm sm:text-base">{workspace.name} — Admin Console</h2>
              <p className="text-[11px] text-slate-400">Manage members, channels, security, and workspace settings</p>
            </div>
          </div>
          <button onClick={onClose} className="p-1.5 text-slate-400 hover:text-white rounded-lg hover:bg-white/10 cursor-pointer">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex flex-1 min-h-0 flex-col md:flex-row">
          {/* Left Nav */}
          <aside className="w-full md:w-56 bg-slate-50 border-b md:border-b-0 md:border-r border-slate-200 p-3 flex md:flex-col gap-1 overflow-x-auto flex-shrink-0">
            {navItems.map((item) => (
              <button
                key={item.id}
                onClick={() => { setTab(item.id); setStatusMsg(null); }}
                className={`flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                  tab === item.id
                    ? 'bg-indigo-600 text-white'
                    : 'text-slate-600 hover:bg-slate-200/70'
                }`}
              >
                {item.icon}
                <span>{item.label}</span>
              </button>
            ))}
          </aside>

          {/* Main Panel */}
          <div className="flex-1 p-6 overflow-y-auto bg-white">
            {errorMsg && (
              <div className="mb-4 p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-medium">
                {errorMsg}
              </div>
            )}
            {statusMsg && (
              <div className="mb-4 p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs font-medium">
                {statusMsg}
              </div>
            )}

            {tab === 'overview' && (
              <div className="space-y-6">
                <h3 className="text-base font-bold text-slate-900">Workspace Analytics</h3>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                  <div className="p-4 rounded-xl border border-slate-200 bg-slate-50/70">
                    <div className="text-xs text-slate-500 font-medium">Members</div>
                    <div className="text-2xl font-bold text-slate-900 mt-1">{analytics?.members?.total ?? (typeof analytics?.members === 'number' ? analytics.members : '—')}</div>
                  </div>
                  <div className="p-4 rounded-xl border border-slate-200 bg-slate-50/70">
                    <div className="text-xs text-slate-500 font-medium">Channels</div>
                    <div className="text-2xl font-bold text-slate-900 mt-1">{analytics?.channels?.total ?? (typeof analytics?.channels === 'number' ? analytics.channels : '—')}</div>
                  </div>
                  <div className="p-4 rounded-xl border border-slate-200 bg-slate-50/70">
                    <div className="text-xs text-slate-500 font-medium">Messages</div>
                    <div className="text-2xl font-bold text-slate-900 mt-1">{analytics?.messages?.total ?? (typeof analytics?.messages === 'number' ? analytics.messages : '—')}</div>
                  </div>
                  <div className="p-4 rounded-xl border border-slate-200 bg-slate-50/70">
                    <div className="text-xs text-slate-500 font-medium">Files</div>
                    <div className="text-2xl font-bold text-slate-900 mt-1">{analytics?.files?.total_files ?? (typeof analytics?.files === 'number' ? analytics.files : '—')}</div>
                  </div>
                </div>
              </div>
            )}

            {tab === 'members' && (
              <div className="space-y-4">
                <h3 className="text-base font-bold text-slate-900">Workspace Members ({members.length})</h3>
                <div className="border border-slate-200 rounded-xl divide-y divide-slate-100">
                  {members.map((m) => (
                    <div key={m.id} className="p-3.5 flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-slate-900 truncate">{m.full_name}</div>
                        <div className="text-xs text-slate-500 truncate">{m.email}</div>
                      </div>
                      <div className="flex items-center gap-2">
                        {m.role === 'owner' ? (
                          <span className="px-2.5 py-1 rounded-md bg-indigo-50 text-indigo-700 text-xs font-semibold">Owner</span>
                        ) : (
                          <select
                            value={m.role || 'member'}
                            onChange={async (e) => {
                              const role = e.target.value;
                              await apiRequest(`/workspaces/${workspace.id}/members/${m.id}/role`, {
                                method: 'PATCH',
                                body: JSON.stringify({ role }),
                              });
                              setMembers((prev) => prev.map((x) => (x.id === m.id ? { ...x, role } : x)));
                              setStatusMsg(`Updated ${m.full_name}'s role to ${role}`);
                            }}
                            className="text-xs border border-slate-200 rounded-lg px-2 py-1 bg-white"
                          >
                            <option value="admin">Admin</option>
                            <option value="member">Member</option>
                            <option value="guest">Guest</option>
                          </select>
                        )}
                        {m.role !== 'owner' && m.id !== currentUser?.id && (
                          <button
                            onClick={async () => {
                              await apiRequest(`/workspaces/${workspace.id}/members/${m.id}/deactivate`, { method: 'POST' });
                              setMembers((prev) => prev.filter((x) => x.id !== m.id));
                              setStatusMsg(`Deactivated ${m.full_name}`);
                            }}
                            className="px-2.5 py-1 text-xs font-medium text-rose-600 hover:bg-rose-50 rounded-lg cursor-pointer"
                          >
                            Deactivate
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {tab === 'invites' && (
              <div className="space-y-4">
                <h3 className="text-base font-bold text-slate-900">Pending Invitations ({invites.length})</h3>
                {invites.length === 0 ? (
                  <p className="text-sm text-slate-500">No pending invitations.</p>
                ) : (
                  <div className="border border-slate-200 rounded-xl divide-y divide-slate-100">
                    {invites.map((inv) => (
                      <div key={inv.id} className="p-3.5 flex items-center justify-between gap-3">
                        <div>
                          <div className="text-sm font-semibold text-slate-900">{inv.email || 'Shareable Link Invite'}</div>
                          <div className="text-xs text-slate-500">Role: {inv.role} • Invited by {inv.invited_by_name || 'Admin'}</div>
                        </div>
                        <button
                          onClick={async () => {
                            await apiRequest(`/workspaces/${workspace.id}/invites/${inv.id}`, { method: 'DELETE' });
                            setInvites((prev) => prev.filter((x) => x.id !== inv.id));
                            setStatusMsg('Invitation revoked');
                          }}
                          className="p-1.5 text-rose-600 hover:bg-rose-50 rounded-lg cursor-pointer"
                          title="Revoke invite"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {tab === 'channels' && (
              <div className="space-y-4">
                <h3 className="text-base font-bold text-slate-900">Channels Governance ({channels.length})</h3>
                <div className="border border-slate-200 rounded-xl divide-y divide-slate-100">
                  {channels.map((ch) => (
                    <div key={ch.id} className="p-3.5 flex items-center justify-between gap-3">
                      <div>
                        <div className="text-sm font-semibold text-slate-900">
                          #{ch.name} {ch.archived_at && <span className="text-xs text-amber-600">(Archived)</span>}
                        </div>
                        <div className="text-xs text-slate-500">{ch.type} • {ch.member_count} members</div>
                      </div>
                      <button
                        onClick={async () => {
                          const archived = !ch.archived_at;
                          const updated = await apiRequest<any>(`/workspaces/${workspace.id}/admin/channels/${ch.id}/archive`, {
                            method: 'POST',
                            body: JSON.stringify({ archived }),
                          });
                          setChannels((prev) => prev.map((x) => (x.id === ch.id ? { ...x, archived_at: updated.archived_at } : x)));
                          setStatusMsg(`#${ch.name} ${archived ? 'archived' : 'restored'}`);
                        }}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer"
                      >
                        {ch.archived_at ? <RotateCcw className="w-3.5 h-3.5" /> : <Archive className="w-3.5 h-3.5" />}
                        <span>{ch.archived_at ? 'Restore' : 'Archive'}</span>
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {tab === 'settings' && (
              <div className="space-y-4 max-w-md">
                <h3 className="text-base font-bold text-slate-900">Workspace Settings</h3>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 uppercase mb-1.5">Workspace Name</label>
                  <input
                    type="text"
                    value={wsName}
                    onChange={(e) => setWsName(e.target.value)}
                    className="w-full px-3.5 py-2 border border-slate-300 rounded-xl text-sm"
                  />
                </div>
                <button
                  onClick={async () => {
                    const updated = await apiRequest<Workspace>(`/workspaces/${workspace.id}/settings`, {
                      method: 'PATCH',
                      body: JSON.stringify({ name: wsName }),
                    });
                    onWorkspaceUpdated?.(updated);
                    setStatusMsg('Workspace name updated');
                  }}
                  className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold rounded-xl cursor-pointer"
                >
                  Save Changes
                </button>
              </div>
            )}

            {tab === 'audit' && (
              <div className="space-y-4">
                <h3 className="text-base font-bold text-slate-900">Security & Audit Logs</h3>
                <div className="border border-slate-200 rounded-xl divide-y divide-slate-100">
                  {auditLogs.length === 0 ? (
                    <div className="p-4 text-sm text-slate-500">No audit events recorded yet.</div>
                  ) : (
                    auditLogs.map((log, i) => (
                      <div key={log.id || i} className="p-3 text-xs flex items-center justify-between gap-2">
                        <div>
                          <span className="font-semibold text-slate-900">{log.action}</span>
                          <span className="text-slate-500 ml-2">by {log.actor_name || log.actor_id}</span>
                        </div>
                        <span className="text-slate-400">{new Date(log.created_at).toLocaleString()}</span>
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
