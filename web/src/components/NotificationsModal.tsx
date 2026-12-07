import React, { useEffect, useState } from 'react';
import { Bell, X, Check, MessageSquare } from 'lucide-react';
import { apiRequest } from '../api';
import { NotificationItem } from '../types';

interface NotificationsModalProps {
  workspaceId: string;
  onClose: () => void;
}

export const NotificationsModal: React.FC<NotificationsModalProps> = ({
  workspaceId,
  onClose,
}) => {
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<'all' | 'mentions' | 'unread'>('all');

  useEffect(() => {
    apiRequest<NotificationItem[]>(`/workspaces/${workspaceId}/notifications`)
      .then((data) => setNotifications(data || []))
      .catch((err) => console.error(err))
      .finally(() => setLoading(false));
  }, [workspaceId]);

  return (
    <div className="fixed inset-0 bg-black/60 flex items-start justify-center pt-20 p-4 z-50">
      <div className="bg-white rounded-xl shadow-2xl max-w-lg w-full overflow-hidden border border-gray-200">
        <div className="flex items-center justify-between px-4 py-3 border-b border-gray-200">
          <div className="flex items-center gap-2">
            <Bell className="w-4 h-4 text-[#1164A3]" />
            <h3 className="font-bold text-gray-800 text-sm">Activity & Mentions</h3>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={async () => {
                await apiRequest(`/workspaces/${workspaceId}/notifications/read-all`, { method: 'POST' });
                setNotifications((prev) => prev.map((n) => ({ ...n, read_at: new Date().toISOString() })));
              }}
              className="text-xs font-semibold text-indigo-600 hover:underline cursor-pointer"
            >
              Mark all read
            </button>
            <button
              onClick={onClose}
              className="p-1 text-gray-400 hover:text-gray-600 rounded-md"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        <div className="flex items-center gap-1.5 px-4 py-2 bg-slate-50 border-b border-gray-200 text-xs font-medium">
          {(['all', 'mentions', 'unread'] as const).map((t) => (
            <button
              key={t}
              onClick={() => setTab(t)}
              className={`px-3 py-1 rounded-lg transition-colors cursor-pointer ${
                tab === t
                  ? 'bg-indigo-600 text-white'
                  : 'text-slate-600 hover:bg-slate-200/70'
              }`}
            >
              {t === 'all' ? 'All' : t === 'mentions' ? '@Mentions' : 'Unread'}
            </button>
          ))}
        </div>

        <div className="max-h-96 overflow-y-auto divide-y divide-gray-100 p-2">
          {loading ? (
            <div className="p-8 text-center text-sm text-gray-400">Loading notifications...</div>
          ) : notifications.length === 0 ? (
            <div className="p-8 text-center text-sm text-gray-500">
              No recent notifications or mentions.
            </div>
          ) : (
            notifications
              .filter((n) => {
                if (tab === 'unread') return !n.read_at;
                if (tab === 'mentions') return n.kind === 'mention' || n.kind === 'thread_reply';
                return true;
              })
              .map((n) => (
              <div
                key={n.id}
                className={`p-3 rounded-lg hover:bg-gray-50 transition-colors ${
                  !n.read_at ? 'bg-blue-50/40' : ''
                }`}
              >
                <div className="flex items-center justify-between text-xs text-gray-500 mb-1">
                  <span className="font-semibold text-gray-800">
                    {n.author_name}{' '}
                    <span className="font-normal text-gray-500">
                      {n.kind === 'mention'
                        ? 'mentioned you'
                        : n.kind === 'dm'
                        ? 'sent you a direct message'
                        : 'replied in your thread'}
                    </span>
                  </span>
                  <span>{new Date(n.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                </div>
                <p className="text-sm text-gray-700 truncate">{n.body}</p>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
};
