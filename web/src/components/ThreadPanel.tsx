import React, { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { Message, User } from '../types';
import { MessageItem } from './MessageItem';
import { MessageComposer } from './MessageComposer';
import { apiRequest } from '../api';

interface ThreadPanelProps {
  parentMessage: Message;
  currentUser: User | null;
  usersMap?: Record<string, string>;
  onClose: () => void;
  onAddReaction: (messageId: string, emoji: string) => void;
  onRemoveReaction: (messageId: string, emoji: string) => void;
  onPinMessage: (messageId: string) => void;
  onDeleteMessage: (messageId: string) => void;
  onEditMessage: (messageId: string, newBody: string) => void;
}

export const ThreadPanel: React.FC<ThreadPanelProps> = ({
  parentMessage,
  currentUser,
  usersMap = {},
  onClose,
  onAddReaction,
  onRemoveReaction,
  onPinMessage,
  onDeleteMessage,
  onEditMessage,
}) => {
  const [replies, setReplies] = useState<Message[]>([]);
  const [loading, setLoading] = useState(true);

  const fetchThread = async () => {
    try {
      const res = await apiRequest<{ parent: Message; replies: Message[] }>(
        `/messages/${parentMessage.id}/thread`
      );
      setReplies(res.replies || []);
    } catch (err) {
      console.error('Failed to fetch thread:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchThread();
  }, [parentMessage.id]);

  const handleSendReply = async (body: string) => {
    try {
      const newReply = await apiRequest<Message>(
        `/channels/${parentMessage.channel_id}/messages`,
        {
          method: 'POST',
          body: JSON.stringify({ body, parent_id: parentMessage.id }),
        }
      );
      setReplies((prev) => [...prev, newReply]);
    } catch (err) {
      console.error('Failed to post thread reply:', err);
    }
  };

  return (
    <div className="w-96 border-l border-gray-200 bg-white flex flex-col h-full shadow-lg z-20">
      {/* Header */}
      <div className="flex items-center justify-between px-4 py-3 border-b border-gray-200">
        <h3 className="font-bold text-gray-800 text-sm">Thread</h3>
        <button
          onClick={onClose}
          className="p-1 text-gray-400 hover:text-gray-600 rounded-md hover:bg-gray-100"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Parent message and replies list */}
      <div className="flex-1 overflow-y-auto divide-y divide-gray-100">
        <div className="bg-gray-50/50">
          <MessageItem
            message={parentMessage}
            currentUser={currentUser}
            usersMap={usersMap}
            onOpenThread={() => {}}
            onAddReaction={onAddReaction}
            onRemoveReaction={onRemoveReaction}
            onPinMessage={onPinMessage}
            onDeleteMessage={onDeleteMessage}
            onEditMessage={onEditMessage}
          />
        </div>

        <div className="px-6 py-2 text-xs font-bold text-gray-400 uppercase tracking-wider bg-white">
          {replies.length} {replies.length === 1 ? 'Reply' : 'Replies'}
        </div>

        {loading ? (
          <div className="p-6 text-center text-xs text-gray-400">Loading replies...</div>
        ) : (
          replies.map((reply) => (
            <MessageItem
              key={reply.id}
              message={reply}
              currentUser={currentUser}
              usersMap={usersMap}
              onOpenThread={() => {}}
              onAddReaction={onAddReaction}
              onRemoveReaction={onRemoveReaction}
              onPinMessage={onPinMessage}
              onDeleteMessage={onDeleteMessage}
              onEditMessage={onEditMessage}
            />
          ))
        )}
      </div>

      {/* Thread Reply Composer */}
      <MessageComposer
        channelName="thread"
        placeholder="Reply in thread..."
        onSendMessage={handleSendReply}
      />
    </div>
  );
};
