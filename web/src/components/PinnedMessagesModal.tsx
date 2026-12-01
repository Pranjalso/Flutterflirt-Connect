import React, { useEffect, useState } from 'react';
import { X, Pin, Trash2 } from 'lucide-react';
import { apiRequest } from '../api';
import { Message } from '../types';

interface PinnedMessagesModalProps {
  channelId: string;
  channelName: string;
  usersMap?: Record<string, string>;
  onClose: () => void;
}

export const PinnedMessagesModal: React.FC<PinnedMessagesModalProps> = ({
  channelId,
  channelName,
  usersMap = {},
  onClose,
}) => {
  const formatBody = (body: string) =>
    body.replace(/<@([0-9a-f-]{36})>/gi, (_, id) => `@${usersMap[id.toLowerCase()] || 'teammate'}`);
  const [pins, setPins] = useState<Message[]>([]);
  const [loading, setLoading] = useState(true);

  const load = () => {
    setLoading(true);
    apiRequest<Message[]>(`/channels/${channelId}/pins`)
      .then((data) => setPins(Array.isArray(data) ? data : []))
      .catch((err) => console.error(err))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    load();
  }, [channelId]);

  const handleUnpin = async (messageId: string) => {
    try {
      await apiRequest(`/messages/${messageId}/pin`, { method: 'DELETE' });
      load();
    } catch (err) {
      console.error(err);
    }
  };

  return (
    <div className="fixed inset-0 bg-black/60 flex items-center justify-center p-4 z-50">
      <div className="bg-white rounded-2xl shadow-2xl max-w-lg w-full overflow-hidden border border-slate-200">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200">
          <div className="flex items-center gap-2">
            <Pin className="w-4 h-4 text-indigo-600" />
            <h3 className="font-bold text-slate-900 text-base">Pinned in #{channelName}</h3>
          </div>
          <button onClick={onClose} className="p-1 text-slate-400 hover:text-slate-600 rounded-lg">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="max-h-96 overflow-y-auto divide-y divide-slate-100 p-3">
          {loading ? (
            <div className="p-8 text-center text-sm text-slate-400">Loading pinned messages...</div>
          ) : pins.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500">
              No pinned messages in this channel yet.
            </div>
          ) : (
            pins.map((m) => (
              <div key={m.id} className="p-3 hover:bg-slate-50 rounded-xl flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-xs font-bold text-slate-900">
                    {m.bot_name || m.author_name || 'User'}
                    <span className="text-slate-400 font-normal ml-2">
                      {new Date(m.created_at).toLocaleDateString()}
                    </span>
                  </div>
                  <p className="text-sm text-slate-700 mt-1 break-words">{formatBody(m.body)}</p>
                </div>
                <button
                  onClick={() => handleUnpin(m.id)}
                  title="Unpin"
                  className="p-1.5 text-slate-400 hover:text-rose-600 rounded-lg hover:bg-rose-50"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
};
