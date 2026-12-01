import React, { useEffect, useState } from 'react';
import {
  X,
  FileText,
  CheckSquare,
  Bookmark,
  Workflow as WorkflowIcon,
  BarChart3,
  Plus,
  Trash2,
  Play,
  CheckCircle2,
  Circle,
} from 'lucide-react';
import { apiRequest } from '../api';

interface CollaborationHubModalProps {
  workspaceId: string;
  initialTab?: 'canvas' | 'tasks' | 'saved' | 'workflows' | 'analytics';
  usersMap?: Record<string, string>;
  onClose: () => void;
}

export const CollaborationHubModal: React.FC<CollaborationHubModalProps> = ({
  workspaceId,
  initialTab = 'canvas',
  usersMap = {},
  onClose,
}) => {
  const formatBody = (body: string) =>
    body.replace(/<@([0-9a-f-]{36})>/gi, (_, id) => `@${usersMap[id.toLowerCase()] || 'teammate'}`);
  const [tab, setTab] = useState(initialTab);
  const [canvases, setCanvases] = useState<any[]>([]);
  const [newCanvasTitle, setNewCanvasTitle] = useState('');
  const [selectedCanvas, setSelectedCanvas] = useState<any | null>(null);

  const [lists, setLists] = useState<any[]>([]);
  const [newListTitle, setNewListTitle] = useState('');
  const [selectedList, setSelectedList] = useState<any | null>(null);
  const [tasks, setTasks] = useState<any[]>([]);
  const [newTaskTitle, setNewTaskTitle] = useState('');

  const [saved, setSaved] = useState<any[]>([]);
  const [workflows, setWorkflows] = useState<any[]>([]);
  const [newWfName, setNewWfName] = useState('');
  const [analytics, setAnalytics] = useState<any | null>(null);
  const [auditLogs, setAuditLogs] = useState<any[]>([]);

  useEffect(() => {
    if (tab === 'canvas') {
      apiRequest<any[]>(`/workspaces/${workspaceId}/canvases`).then((d) => setCanvases(Array.isArray(d) ? d : []));
    } else if (tab === 'tasks') {
      apiRequest<any[]>(`/workspaces/${workspaceId}/lists`).then((d) => {
        const arr = Array.isArray(d) ? d : [];
        setLists(arr);
        if (arr[0] && !selectedList) setSelectedList(arr[0]);
      });
    } else if (tab === 'saved') {
      apiRequest<any[]>(`/workspaces/${workspaceId}/saved`).then((d) => setSaved(Array.isArray(d) ? d : []));
    } else if (tab === 'workflows') {
      apiRequest<any[]>(`/workspaces/${workspaceId}/workflows`).then((d) => setWorkflows(Array.isArray(d) ? d : []));
    } else if (tab === 'analytics') {
      apiRequest(`/workspaces/${workspaceId}/analytics`).then(setAnalytics).catch(() => {});
      apiRequest<any[]>(`/workspaces/${workspaceId}/audit-logs`)
        .then((d) => setAuditLogs(Array.isArray(d) ? d : []))
        .catch(() => {});
    }
  }, [tab, workspaceId]);

  useEffect(() => {
    if (selectedList) {
      apiRequest<any[]>(`/lists/${selectedList.id}/tasks`).then((d) => setTasks(Array.isArray(d) ? d : []));
    }
  }, [selectedList?.id]);

  const handleCreateCanvas = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCanvasTitle.trim()) return;
    const c = await apiRequest(`/workspaces/${workspaceId}/canvases`, {
      method: 'POST',
      body: JSON.stringify({ title: newCanvasTitle, content: '# ' + newCanvasTitle + '\n\nStart writing...' }),
    });
    setCanvases((p) => [c, ...p]);
    setSelectedCanvas(c);
    setNewCanvasTitle('');
  };

  const handleSaveCanvas = async () => {
    if (!selectedCanvas) return;
    const updated = await apiRequest(`/canvases/${selectedCanvas.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ title: selectedCanvas.title, content: selectedCanvas.content }),
    });
    setCanvases((p) => p.map((c) => (c.id === updated.id ? updated : c)));
  };

  const handleCreateList = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newListTitle.trim()) return;
    const l = await apiRequest(`/workspaces/${workspaceId}/lists`, {
      method: 'POST',
      body: JSON.stringify({ title: newListTitle }),
    });
    setLists((p) => [l, ...p]);
    setSelectedList(l);
    setNewListTitle('');
  };

  const handleCreateTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedList || !newTaskTitle.trim()) return;
    const t = await apiRequest(`/lists/${selectedList.id}/tasks`, {
      method: 'POST',
      body: JSON.stringify({ title: newTaskTitle }),
    });
    setTasks((p) => [t, ...p]);
    setNewTaskTitle('');
  };

  const handleToggleTask = async (t: any) => {
    const nextStatus = t.status === 'done' ? 'todo' : 'done';
    const updated = await apiRequest(`/tasks/${t.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ status: nextStatus }),
    });
    setTasks((p) => p.map((x) => (x.id === updated.id ? updated : x)));
  };

  const handleCreateWorkflow = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newWfName.trim()) return;
    const w = await apiRequest(`/workspaces/${workspaceId}/workflows`, {
      method: 'POST',
      body: JSON.stringify({
        name: newWfName,
        trigger_type: 'member_joined',
        action_type: 'post_message',
      }),
    });
    setWorkflows((p) => [w, ...p]);
    setNewWfName('');
  };

  return (
    <div className="fixed inset-0 bg-black/60 flex items-center justify-center p-4 z-50">
      <div className="bg-white rounded-2xl shadow-2xl max-w-4xl w-full h-[80vh] flex flex-col overflow-hidden border border-slate-200">
        {/* Header & Tabs */}
        <div className="flex items-center justify-between px-6 py-3.5 border-b border-slate-200 bg-slate-50">
          <div className="flex items-center gap-2 overflow-x-auto">
            {[
              { id: 'canvas', label: 'Canvas', icon: FileText },
              { id: 'tasks', label: 'Tasks & Lists', icon: CheckSquare },
              { id: 'saved', label: 'Saved Items', icon: Bookmark },
              { id: 'workflows', label: 'Workflows', icon: WorkflowIcon },
              { id: 'analytics', label: 'Admin & Audit', icon: BarChart3 },
            ].map((item) => {
              const Icon = item.icon;
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => setTab(item.id as any)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer ${
                    active ? 'bg-indigo-600 text-white shadow-sm' : 'text-slate-600 hover:bg-slate-200/70'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </div>
          <button onClick={onClose} className="p-1.5 text-slate-400 hover:text-slate-600 rounded-lg cursor-pointer">
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-6">
          {tab === 'canvas' && (
            <div className="grid md:grid-cols-12 gap-6 h-full">
              <div className="md:col-span-4 space-y-3 border-r border-slate-100 pr-4">
                <form onSubmit={handleCreateCanvas} className="flex gap-2">
                  <input
                    type="text"
                    value={newCanvasTitle}
                    onChange={(e) => setNewCanvasTitle(e.target.value)}
                    placeholder="New canvas title..."
                    className="flex-1 px-3 py-1.5 border border-slate-200 rounded-lg text-xs"
                  />
                  <button type="submit" className="p-2 bg-indigo-600 text-white rounded-lg cursor-pointer">
                    <Plus className="w-3.5 h-3.5" />
                  </button>
                </form>
                <div className="space-y-1">
                  {canvases.map((c) => (
                    <button
                      key={c.id}
                      onClick={() => setSelectedCanvas(c)}
                      className={`w-full text-left p-2.5 rounded-lg text-xs font-medium cursor-pointer ${
                        selectedCanvas?.id === c.id ? 'bg-indigo-50 text-indigo-700' : 'hover:bg-slate-50'
                      }`}
                    >
                      {c.title}
                    </button>
                  ))}
                </div>
              </div>
              <div className="md:col-span-8 flex flex-col">
                {selectedCanvas ? (
                  <>
                    <div className="flex items-center justify-between mb-3">
                      <input
                        type="text"
                        value={selectedCanvas.title}
                        onChange={(e) => setSelectedCanvas({ ...selectedCanvas, title: e.target.value })}
                        className="font-bold text-lg text-slate-900 focus:outline-none flex-1"
                      />
                      <button
                        onClick={handleSaveCanvas}
                        className="px-3 py-1.5 bg-indigo-600 text-white text-xs font-semibold rounded-lg cursor-pointer"
                      >
                        Save Canvas
                      </button>
                    </div>
                    <textarea
                      value={selectedCanvas.content}
                      onChange={(e) => setSelectedCanvas({ ...selectedCanvas, content: e.target.value })}
                      className="flex-1 w-full p-3 border border-slate-200 rounded-xl text-sm font-mono focus:outline-none"
                    />
                  </>
                ) : (
                  <div className="flex-1 flex items-center justify-center text-xs text-slate-400">
                    Select or create a Canvas document
                  </div>
                )}
              </div>
            </div>
          )}

          {tab === 'tasks' && (
            <div className="grid md:grid-cols-12 gap-6">
              <div className="md:col-span-4 space-y-3 border-r border-slate-100 pr-4">
                <form onSubmit={handleCreateList} className="flex gap-2">
                  <input
                    type="text"
                    value={newListTitle}
                    onChange={(e) => setNewListTitle(e.target.value)}
                    placeholder="New list..."
                    className="flex-1 px-3 py-1.5 border border-slate-200 rounded-lg text-xs"
                  />
                  <button type="submit" className="p-2 bg-indigo-600 text-white rounded-lg cursor-pointer">
                    <Plus className="w-3.5 h-3.5" />
                  </button>
                </form>
                <div className="space-y-1">
                  {lists.map((l) => (
                    <button
                      key={l.id}
                      onClick={() => setSelectedList(l)}
                      className={`w-full text-left p-2.5 rounded-lg text-xs font-medium cursor-pointer ${
                        selectedList?.id === l.id ? 'bg-indigo-50 text-indigo-700' : 'hover:bg-slate-50'
                      }`}
                    >
                      {l.title}
                    </button>
                  ))}
                </div>
              </div>
              <div className="md:col-span-8 space-y-3">
                {selectedList ? (
                  <>
                    <form onSubmit={handleCreateTask} className="flex gap-2">
                      <input
                        type="text"
                        value={newTaskTitle}
                        onChange={(e) => setNewTaskTitle(e.target.value)}
                        placeholder={`Add task to ${selectedList.title}...`}
                        className="flex-1 px-3 py-2 border border-slate-200 rounded-xl text-xs"
                      />
                      <button
                        type="submit"
                        className="px-4 py-2 bg-indigo-600 text-white text-xs font-semibold rounded-xl cursor-pointer"
                      >
                        Add Task
                      </button>
                    </form>
                    <div className="divide-y divide-slate-100">
                      {tasks.map((t) => (
                        <div key={t.id} className="py-2.5 flex items-center justify-between">
                          <button
                            onClick={() => handleToggleTask(t)}
                            className="flex items-center gap-2.5 text-left cursor-pointer"
                          >
                            {t.status === 'done' ? (
                              <CheckCircle2 className="w-4 h-4 text-emerald-500" />
                            ) : (
                              <Circle className="w-4 h-4 text-slate-300" />
                            )}
                            <span className={`text-sm ${t.status === 'done' ? 'line-through text-slate-400' : 'text-slate-800'}`}>
                              {t.title}
                            </span>
                          </button>
                          <span className="text-[10px] uppercase font-bold px-2 py-0.5 rounded bg-slate-100 text-slate-600">
                            {t.priority}
                          </span>
                        </div>
                      ))}
                    </div>
                  </>
                ) : (
                  <div className="text-xs text-slate-400">Create a task list to get started.</div>
                )}
              </div>
            </div>
          )}

          {tab === 'saved' && (
            <div className="space-y-3">
              {saved.length === 0 ? (
                <div className="text-center py-12 text-xs text-slate-400">No saved messages yet.</div>
              ) : (
                saved.map((m) => (
                  <div key={m.id} className="p-3.5 border border-slate-200 rounded-xl flex justify-between items-start">
                    <div>
                      <div className="text-xs font-bold text-slate-900">{m.author_name || 'User'}</div>
                      <p className="text-sm text-slate-700 mt-1">{formatBody(m.body)}</p>
                    </div>
                    <button
                      onClick={async () => {
                        await apiRequest(`/messages/${m.id}/save`, { method: 'DELETE' });
                        setSaved((p) => p.filter((x) => x.id !== m.id));
                      }}
                      className="text-slate-400 hover:text-rose-500 cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))
              )}
            </div>
          )}

          {tab === 'workflows' && (
            <div className="space-y-4">
              <form onSubmit={handleCreateWorkflow} className="flex gap-2">
                <input
                  type="text"
                  value={newWfName}
                  onChange={(e) => setNewWfName(e.target.value)}
                  placeholder="Workflow name (e.g. Welcome New Members)"
                  className="flex-1 px-3 py-2 border border-slate-200 rounded-xl text-xs"
                />
                <button
                  type="submit"
                  className="px-4 py-2 bg-indigo-600 text-white text-xs font-semibold rounded-xl cursor-pointer"
                >
                  Create Workflow
                </button>
              </form>
              <div className="divide-y divide-slate-100">
                {workflows.map((w) => (
                  <div key={w.id} className="py-3 flex items-center justify-between">
                    <div>
                      <div className="font-semibold text-sm text-slate-900">{w.name}</div>
                      <div className="text-xs text-slate-500">
                        Trigger: {w.trigger_type} → Action: {w.action_type}
                      </div>
                    </div>
                    <button
                      onClick={() => apiRequest(`/workflows/${w.id}/run`, { method: 'POST' })}
                      className="px-3 py-1.5 bg-emerald-50 text-emerald-700 hover:bg-emerald-100 rounded-lg text-xs font-semibold flex items-center gap-1 cursor-pointer"
                    >
                      <Play className="w-3.5 h-3.5" /> Run
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {tab === 'analytics' && (
            <div className="space-y-6">
              {analytics && (
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                  <div className="p-4 bg-slate-50 rounded-xl border border-slate-200">
                    <div className="text-xs text-slate-500">Active Users</div>
                    <div className="text-2xl font-bold text-slate-900 mt-1">{analytics.users?.active ?? 0}</div>
                  </div>
                  <div className="p-4 bg-slate-50 rounded-xl border border-slate-200">
                    <div className="text-xs text-slate-500">Channels</div>
                    <div className="text-2xl font-bold text-slate-900 mt-1">{analytics.channels?.total ?? 0}</div>
                  </div>
                  <div className="p-4 bg-slate-50 rounded-xl border border-slate-200">
                    <div className="text-xs text-slate-500">Messages</div>
                    <div className="text-2xl font-bold text-slate-900 mt-1">{analytics.messages?.total ?? 0}</div>
                  </div>
                  <div className="p-4 bg-slate-50 rounded-xl border border-slate-200">
                    <div className="text-xs text-slate-500">Files</div>
                    <div className="text-2xl font-bold text-slate-900 mt-1">{analytics.files?.total_files ?? 0}</div>
                  </div>
                </div>
              )}
              <div>
                <h4 className="font-bold text-xs uppercase tracking-wider text-slate-500 mb-2">Recent Audit Logs</h4>
                <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl px-4">
                  {auditLogs.length === 0 ? (
                    <div className="py-4 text-xs text-slate-400">No audit events yet.</div>
                  ) : (
                    auditLogs.map((a) => (
                      <div key={a.id} className="py-2.5 flex justify-between text-xs">
                        <span className="font-medium text-slate-800">
                          {a.actor_name || 'System'} · {a.action}
                        </span>
                        <span className="text-slate-400">{new Date(a.created_at).toLocaleString()}</span>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
