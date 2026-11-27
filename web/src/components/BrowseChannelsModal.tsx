import React, { useEffect, useState } from 'react';
import { X, Hash, Check, Plus } from 'lucide-react';
import { apiRequest } from '../api';

interface BrowseChannelItem {
  id: string;
  name: string;
  topic?: string | null;
  purpose?: string | null;
  member_count: number;
  joined: boolean;
}

interface BrowseChannelsModalProps {
  workspaceId: string;
  onClose: () => void;
  onJoinedOrLeft: () => void;
}

export const BrowseChannelsModal: React.FC<BrowseChannelsModalProps> = ({
  workspaceId,
  onClose,
  onJoinedOrLeft,
}) => {
  const [channels, setChannels] = useState<BrowseChannelItem[]>([]);
  const [loading, setLoading] = useState(true);

  const load = () => {
    setLoading(true);
    apiRequest<BrowseChannelItem[]>(`/workspaces/${workspaceId}/channels/browse`)
      .then((data) => setChannels(Array.isArray(data) ? data : []))
      .catch((err) => console.error(err))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    load();
  }, [workspaceId]);

  const handleToggle = async (ch: BrowseChannelItem) => {
    try {
      await apiRequest(`/channels/${ch.id}/${ch.joined ? 'leave' : 'join'}`, {
        method: 'POST',
      });
      load();
      onJoinedOrLeft();
    } catch (err) {
      console.error(err);
    }
  };

  return (
    <div className="fixed inset-0 bg-black/60 flex items-center justify-center p-4 z-50">
      <div className="bg-white rounded-2xl shadow-2xl max-w-lg w-full overflow-hidden border border-slate-200">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200">
          <h3 className="font-bold text-slate-900 text-base">Browse Public Channels</h3>
          <button onClick={onClose} className="p-1 text-slate-400 hover:text-slate-600 rounded-lg">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="max-h-96 overflow-y-auto divide-y divide-slate-100 p-3">
          {loading ? (
            <div className="p-8 text-center text-sm text-slate-400">Loading channels...</div>
          ) : channels.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500">No public channels found.</div>
          ) : (
            channels.map((ch) => (
              <div key={ch.id} className="flex items-center justify-between p-3 hover:bg-slate-50 rounded-xl">
                <div className="min-w-0 pr-4">
                  <div className="flex items-center gap-1.5 font-semibold text-sm text-slate-900">
                    <Hash className="w-4 h-4 text-slate-400" />
                    <span>{ch.name}</span>
                  </div>
                  <p className="text-xs text-slate-500 mt-0.5 truncate">
                    {ch.topic || ch.purpose || `${ch.member_count} members`}
                  </p>
                </div>
                <button
                  onClick={() => handleToggle(ch)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1 transition-colors cursor-pointer ${
                    ch.joined
                      ? 'bg-slate-100 text-slate-700 hover:bg-rose-50 hover:text-rose-600'
                      : 'bg-indigo-600 text-white hover:bg-indigo-700'
                  }`}
                >
                  {ch.joined ? (
                    <>
                      <Check className="w-3.5 h-3.5" /> Joined
                    </>
                  ) : (
                    <>
                      <Plus className="w-3.5 h-3.5" /> Join
                    </>
                  )}
                </button>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
};
