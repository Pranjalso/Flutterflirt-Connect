import React, { useState } from 'react';
import { 
  Smile, 
  MessageSquare, 
  Pin, 
  Trash2, 
  Edit3, 
  FileText, 
  Check, 
  X,
  Bot
} from 'lucide-react';
import { Message, User } from '../types';

interface MessageItemProps {
  message: Message;
  currentUser: User | null;
  onOpenThread: (message: Message) => void;
  onAddReaction: (messageId: string, emoji: string) => void;
  onRemoveReaction: (messageId: string, emoji: string) => void;
  onPinMessage: (messageId: string) => void;
  onDeleteMessage: (messageId: string) => void;
  onEditMessage: (messageId: string, newBody: string) => void;
}

const COMMON_EMOJIS = ['👍', '❤️', '🔥', '🎉', '🚀', '👀'];

export const MessageItem: React.FC<MessageItemProps> = ({
  message,
  currentUser,
  onOpenThread,
  onAddReaction,
  onRemoveReaction,
  onPinMessage,
  onDeleteMessage,
  onEditMessage,
}) => {
  const [isEditing, setIsEditing] = useState(false);
  const [editBody, setEditBody] = useState(message.body);
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);

  const isAuthor = message.user_id === currentUser?.id;
  const isBot = !message.user_id && message.bot_name;

  const handleSaveEdit = () => {
    if (editBody.trim() && editBody !== message.body) {
      onEditMessage(message.id, editBody);
    }
    setIsEditing(false);
  };

  const formattedTime = new Date(message.created_at).toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
  });

  return (
    <div className="group relative flex gap-3 px-6 py-2.5 hover:bg-gray-50 transition-colors">
      {/* Avatar */}
      <div className="flex-shrink-0 pt-0.5">
        {isBot ? (
          <div className="w-9 h-9 rounded-lg bg-emerald-100 text-emerald-700 flex items-center justify-center font-bold text-xs">
            <Bot className="w-5 h-5" />
          </div>
        ) : (
          <div className="w-9 h-9 rounded-lg bg-indigo-100 text-indigo-700 flex items-center justify-center font-bold text-sm">
            {message.author_name?.charAt(0) || 'U'}
          </div>
        )}
      </div>

      {/* Content */}
      <div className="flex-1 min-w-0">
        <div className="flex items-baseline gap-2 mb-0.5">
          <span className="font-bold text-sm text-gray-900">
            {message.bot_name || message.author_name || 'Anonymous'}
          </span>
          {isBot && (
            <span className="bg-gray-200 text-gray-700 text-[10px] font-semibold uppercase px-1 rounded">
              APP
            </span>
          )}
          <span className="text-xs text-gray-400">{formattedTime}</span>
          {message.edited_at && (
            <span className="text-[11px] text-gray-400 italic">(edited)</span>
          )}
        </div>

        {/* Message Body / Editing input */}
        {isEditing ? (
          <div className="mt-1">
            <textarea
              value={editBody}
              onChange={(e) => setEditBody(e.target.value)}
              className="w-full p-2 border border-blue-400 rounded-lg text-sm focus:outline-none"
              rows={2}
            />
            <div className="flex gap-2 mt-1.5">
              <button
                onClick={handleSaveEdit}
                className="bg-[#007a5a] text-white text-xs px-2.5 py-1 rounded font-medium flex items-center gap-1 hover:bg-[#148567]"
              >
                <Check className="w-3 h-3" /> Save
              </button>
              <button
                onClick={() => { setIsEditing(false); setEditBody(message.body); }}
                className="bg-gray-200 text-gray-700 text-xs px-2.5 py-1 rounded font-medium flex items-center gap-1 hover:bg-gray-300"
              >
                <X className="w-3 h-3" /> Cancel
              </button>
            </div>
          </div>
        ) : (
          <div className="text-sm text-gray-800 break-words whitespace-pre-wrap leading-relaxed">
            {message.body}
          </div>
        )}

        {/* File attachments */}
        {message.files && message.files.length > 0 && (
          <div className="mt-2 space-y-1">
            {message.files.map((file) => (
              <div
                key={file.id}
                className="inline-flex items-center gap-2 p-2 border border-gray-200 rounded-lg bg-white text-xs text-gray-700 max-w-sm"
              >
                <FileText className="w-4 h-4 text-blue-500 flex-shrink-0" />
                <span className="truncate font-medium">{file.filename}</span>
                <span className="text-gray-400">
                  ({Math.round(file.size_bytes / 1024)} KB)
                </span>
              </div>
            ))}
          </div>
        )}

        {/* Reactions List */}
        {message.reactions && message.reactions.length > 0 && (
          <div className="flex flex-wrap gap-1.5 mt-2">
            {message.reactions.map((r) => {
              const hasReacted = currentUser && r.users.includes(currentUser.id);
              return (
                <button
                  key={r.emoji}
                  onClick={() => {
                    if (hasReacted) {
                      onRemoveReaction(message.id, r.emoji);
                    } else {
                      onAddReaction(message.id, r.emoji);
                    }
                  }}
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs border transition-colors ${
                    hasReacted
                      ? 'bg-blue-50 border-blue-300 text-blue-700'
                      : 'bg-gray-50 border-gray-200 text-gray-600 hover:bg-gray-100'
                  }`}
                >
                  <span>{r.emoji}</span>
                  <span className="font-semibold text-[11px]">{r.count}</span>
                </button>
              );
            })}
          </div>
        )}

        {/* Thread replies link */}
        {message.reply_count > 0 && (
          <button
            onClick={() => onOpenThread(message)}
            className="flex items-center gap-1.5 text-xs text-[#1164A3] font-semibold hover:underline mt-2"
          >
            <MessageSquare className="w-3.5 h-3.5" />
            <span>
              {message.reply_count} {message.reply_count === 1 ? 'reply' : 'replies'}
            </span>
          </button>
        )}
      </div>

      {/* Floating Action Bar */}
      <div className="absolute right-6 top-1 opacity-0 group-hover:opacity-100 transition-opacity flex items-center bg-white border border-gray-200 rounded-lg shadow-sm">
        <div className="relative">
          <button
            onClick={() => setShowEmojiPicker(!showEmojiPicker)}
            title="Add Reaction"
            className="p-1.5 text-gray-500 hover:text-gray-800 hover:bg-gray-100 rounded-l-lg"
          >
            <Smile className="w-4 h-4" />
          </button>
          {showEmojiPicker && (
            <div className="absolute right-0 top-8 bg-white border border-gray-200 shadow-xl rounded-lg p-1.5 flex gap-1 z-50">
              {COMMON_EMOJIS.map((emoji) => (
                <button
                  key={emoji}
                  onClick={() => {
                    onAddReaction(message.id, emoji);
                    setShowEmojiPicker(false);
                  }}
                  className="p-1 text-base hover:scale-125 transition-transform"
                >
                  {emoji}
                </button>
              ))}
            </div>
          )}
        </div>

        <button
          onClick={() => onOpenThread(message)}
          title="Reply in Thread"
          className="p-1.5 text-gray-500 hover:text-gray-800 hover:bg-gray-100"
        >
          <MessageSquare className="w-4 h-4" />
        </button>

        <button
          onClick={() => onPinMessage(message.id)}
          title="Pin Message"
          className="p-1.5 text-gray-500 hover:text-gray-800 hover:bg-gray-100"
        >
          <Pin className="w-4 h-4" />
        </button>

        {isAuthor && (
          <button
            onClick={() => setIsEditing(true)}
            title="Edit Message"
            className="p-1.5 text-gray-500 hover:text-gray-800 hover:bg-gray-100"
          >
            <Edit3 className="w-4 h-4" />
          </button>
        )}

        {(isAuthor || currentUser?.role === 'admin' || currentUser?.role === 'owner') && (
          <button
            onClick={() => onDeleteMessage(message.id)}
            title="Delete Message"
            className="p-1.5 text-red-500 hover:text-red-700 hover:bg-red-50 rounded-r-lg"
          >
            <Trash2 className="w-4 h-4" />
          </button>
        )}
      </div>
    </div>
  );
};
