import React, { useEffect, useState } from 'react';
import { X, UserPlus, UserCheck } from 'lucide-react';
import { apiRequest } from '../api';
import { Channel, User } from '../types';

interface DirectMessageModalProps {
  workspaceId: string;
  currentUserId?: string;
  onClose: () => void;
  onOpened: (channel: Channel) => void;
}

export const DirectMessageModal: React.FC<DirectMessageModalProps> = ({
  workspaceId,
  currentUserId,
  onClose,
  onOpened,
}) => {
  const [members, setMembers] = useState<User[]>([]);
  const [selectedUserIds, setSelectedUserIds] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    apiRequest<User[]>(`/workspaces/${workspaceId}/members`)
      .then((data) => {
        setMembers((data || []).filter((m) => m.id !== currentUserId));
      })
      .catch((err) => console.error(err))
      .finally(() => setLoading(false));
  }, [workspaceId, currentUserId]);

  const toggleUser = (userId: string) => {
    if (selectedUserIds.includes(userId)) {
      setSelectedUserIds(selectedUserIds.filter((id) => id !== userId));
    } else {
      setSelectedUserIds([...selectedUserIds, userId]);
    }
  };

  const handleStartDM = async () => {
    if (!selectedUserIds.length) return;
    try {
      const ch = await apiRequest<Channel>(`/workspaces/${workspaceId}/dms`, {
        method: 'POST',
        body: JSON.stringify({ user_ids: selectedUserIds }),
      });
      onOpened(ch);
      onClose();
    } catch (err) {
      console.error('Failed to open DM:', err);
    }
  };

  return (
    <div className="fixed inset-0 bg-black/60 flex items-center justify-center p-4 z-50">
      <div className="bg-white rounded-xl shadow-2xl max-w-md w-full overflow-hidden border border-gray-100">
        <div className="flex items-center justify-between px-6 py-4 border-b border-gray-200">
          <h3 className="font-bold text-gray-900 text-base">Direct Message</h3>
          <button onClick={onClose} className="p-1 text-gray-400 hover:text-gray-600 rounded-md">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-4 max-h-80 overflow-y-auto space-y-1">
          {loading ? (
            <div className="p-6 text-center text-xs text-gray-400">Loading members...</div>
          ) : members.length === 0 ? (
            <div className="p-6 text-center text-xs text-gray-500">No other members in workspace.</div>
          ) : (
            members.map((member) => {
              const isSelected = selectedUserIds.includes(member.id);
              return (
                <div
                  key={member.id}
                  onClick={() => toggleUser(member.id)}
                  className={`flex items-center justify-between p-2.5 rounded-lg cursor-pointer transition-colors ${
                    isSelected ? 'bg-blue-50 border border-blue-200' : 'hover:bg-gray-50 border border-transparent'
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <div className="w-8 h-8 rounded-lg bg-gray-200 text-gray-700 font-bold flex items-center justify-center text-xs">
                      {member.full_name?.charAt(0) || 'U'}
                    </div>
                    <div>
                      <p className="text-sm font-semibold text-gray-800">{member.full_name}</p>
                      <p className="text-xs text-gray-400">{member.email}</p>
                    </div>
                  </div>
                  {isSelected ? (
                    <UserCheck className="w-4 h-4 text-[#1164A3]" />
                  ) : (
                    <UserPlus className="w-4 h-4 text-gray-300" />
                  )}
                </div>
              );
            })
          )}
        </div>

        <div className="p-4 bg-gray-50 border-t border-gray-100 flex justify-end gap-2">
          <button
            onClick={onClose}
            className="px-4 py-2 border border-gray-300 rounded-lg text-sm font-medium text-gray-700 hover:bg-white"
          >
            Cancel
          </button>
          <button
            onClick={handleStartDM}
            disabled={!selectedUserIds.length}
            className="px-4 py-2 bg-[#007a5a] hover:bg-[#148567] text-white rounded-lg text-sm font-semibold disabled:opacity-50 transition-colors"
          >
            Start Conversation
          </button>
        </div>
      </div>
    </div>
  );
};
