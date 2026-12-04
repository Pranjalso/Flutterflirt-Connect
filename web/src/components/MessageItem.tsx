import React, { useState } from 'react';
import { apiRequest } from '../api';
import { 
  Smile, 
  MessageSquare, 
  Pin, 
  Trash2, 
  Edit3, 
  FileText, 
  Check, 
  X,
  Bot,
  Bookmark
} from 'lucide-react';
import { Message, User } from '../types';

interface MessageItemProps {
  message: Message;
  currentUser: User | null;
  usersMap?: Record<string, string>; // userId -> full_name
  onOpenThread: (message: Message) => void;
  onAddReaction: (messageId: string, emoji: string) => void;
  onRemoveReaction: (messageId: string, emoji: string) => void;
  onPinMessage: (messageId: string) => void;
  onSaveMessage?: (messageId: string) => void;
  onDeleteMessage: (messageId: string) => void;
  onEditMessage: (messageId: string, newBody: string) => void;
  onViewProfile?: (userId: string) => void;
}

const COMMON_EMOJIS = ['👍', '❤️', '🔥', '🎉', '🚀', '👀'];

export const MessageItem: React.FC<MessageItemProps> = ({
  message,
  currentUser,
  usersMap = {},
  onOpenThread,
  onAddReaction,
  onRemoveReaction,
  onPinMessage,
  onSaveMessage,
  onDeleteMessage,
  onEditMessage,
  onViewProfile,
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

  // Render message body with Slack-style mention pill replacement
  const renderMessageBody = (body: string) => {
    const mentionRegex = /<@([0-9a-f-]{36})>/gi;
    const parts = [];
    let lastIndex = 0;
    let match;

    while ((match = mentionRegex.exec(body)) !== null) {
      const start = match.index;
      const end = mentionRegex.lastIndex;
      const userId = match[1].toLowerCase();

      if (start > lastIndex) {
        parts.push(body.slice(lastIndex, start));
      }

      const name = usersMap[userId] || 'teammate';
      parts.push(
        <span
          key={`${userId}-${start}`}
          className="inline-flex items-center px-1.5 py-0.5 mx-0.5 rounded-md bg-indigo-100 text-indigo-700 font-semibold text-xs border border-indigo-200/80"
        >
          @{name}
        </span>
      );

      lastIndex = end;
    }

    if (lastIndex < body.length) {
      parts.push(body.slice(lastIndex));
    }

    return parts.length > 0 ? parts : body;
  };

  return (
    <div className="group relative flex gap-3.5 px-6 py-2.5 hover:bg-white transition-all rounded-xl mx-2 my-0.5 border border-transparent hover:border-slate-200/80 hover:shadow-sm">
      {/* Avatar */}
      <div className="flex-shrink-0 pt-0.5">
        {isBot ? (
          <div className="w-9 h-9 rounded-xl bg-gradient-to-tr from-emerald-600 to-teal-500 text-white flex items-center justify-center font-bold text-xs shadow-sm">
            <Bot className="w-5 h-5" />
          </div>
        ) : (
          <button
            type="button"
            onClick={() => message.user_id && onViewProfile?.(message.user_id)}
            className="w-9 h-9 rounded-xl bg-gradient-to-tr from-indigo-600 to-violet-500 text-white flex items-center justify-center font-bold text-sm shadow-sm hover:opacity-90 cursor-pointer"
          >
            {message.author_name?.charAt(0) || 'U'}
          </button>
        )}
      </div>

      {/* Content */}
      <div className="flex-1 min-w-0">
        <div className="flex items-baseline gap-2 mb-0.5">
          <button
            type="button"
            onClick={() => !isBot && message.user_id && onViewProfile?.(message.user_id)}
            className={`font-bold text-sm text-slate-900 ${!isBot ? 'hover:underline cursor-pointer' : ''}`}
          >
            {message.bot_name || message.author_name || 'Anonymous'}
          </button>
          {isBot && (
            <span className="bg-emerald-100 text-emerald-800 text-[10px] font-bold uppercase px-1.5 py-0.5 rounded-full border border-emerald-200">
              BOT
            </span>
          )}
          <span className="text-xs text-slate-400 font-medium">{formattedTime}</span>
          {message.edited_at && (
            <span className="text-[11px] text-slate-400 italic">(edited)</span>
          )}
        </div>

        {/* Message Body */}
        {isEditing ? (
          <div className="mt-1">
            <textarea
              value={editBody}
              onChange={(e) => setEditBody(e.target.value)}
              className="w-full p-2.5 bg-slate-50 border border-indigo-400 rounded-xl text-sm text-slate-800 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
              rows={2}
            />
            <div className="flex gap-2 mt-2">
              <button
                onClick={handleSaveEdit}
                className="bg-indigo-600 hover:bg-indigo-700 text-white text-xs px-3 py-1.5 rounded-lg font-semibold flex items-center gap-1 shadow-sm transition-colors"
              >
                <Check className="w-3.5 h-3.5" /> Save Changes
              </button>
              <button
                onClick={() => { setIsEditing(false); setEditBody(message.body); }}
                className="bg-slate-200 hover:bg-slate-300 text-slate-700 text-xs px-3 py-1.5 rounded-lg font-semibold flex items-center gap-1 transition-colors"
              >
                <X className="w-3.5 h-3.5" /> Cancel
              </button>
            </div>
          </div>
        ) : (
          <div className="text-sm text-slate-800 break-words whitespace-pre-wrap leading-relaxed font-normal">
            {renderMessageBody(message.body)}
          </div>
        )}

        {/* File attachments */}
        {message.files && message.files.length > 0 && (
          <div className="mt-2 flex flex-wrap gap-2">
            {message.files.map((file) => (
              <button
                key={file.id}
                type="button"
                onClick={async () => {
                  try {
                    const res = await apiRequest<{ download_url: string }>(`/files/${file.id}/download`);
                    if (res?.download_url) window.open(res.download_url, '_blank', 'noopener,noreferrer');
                  } catch (err) {
                    console.error('Failed to open file:', err);
                  }
                }}
                className="inline-flex items-center gap-2.5 px-3 py-2 border border-slate-200 hover:border-indigo-300 hover:bg-indigo-50/40 rounded-xl bg-white text-xs text-slate-700 max-w-sm shadow-sm transition-colors cursor-pointer"
                title="Click to open/download file"
              >
                <FileText className="w-4 h-4 text-indigo-500 flex-shrink-0" />
                <span className="truncate font-medium">{file.filename}</span>
                <span className="text-slate-400">
                  ({Math.max(1, Math.round((file.size_bytes || 0) / 1024))} KB)
                </span>
              </button>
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
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold border transition-all ${
                    hasReacted
                      ? 'bg-indigo-50 border-indigo-300 text-indigo-700 shadow-sm'
                      : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  <span>{r.emoji}</span>
                  <span className="text-[11px]">{r.count}</span>
                </button>
              );
            })}
          </div>
        )}

        {/* Thread replies pill */}
        {message.reply_count > 0 && (
          <button
            onClick={() => onOpenThread(message)}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 mt-2 text-xs text-indigo-600 font-bold bg-indigo-50/80 hover:bg-indigo-100 rounded-lg transition-colors border border-indigo-100"
          >
            <MessageSquare className="w-3.5 h-3.5" />
            <span>
              {message.reply_count} {message.reply_count === 1 ? 'reply' : 'replies'}
            </span>
          </button>
        )}
      </div>

      {/* Floating Action Bar */}
      <div className="absolute right-4 top-2 opacity-0 group-hover:opacity-100 transition-opacity flex items-center bg-white border border-slate-200 rounded-xl shadow-md p-0.5">
        <div className="relative">
          <button
            onClick={() => setShowEmojiPicker(!showEmojiPicker)}
            title="React"
            className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors"
          >
            <Smile className="w-4 h-4" />
          </button>
          {showEmojiPicker && (
            <div className="absolute right-0 top-9 bg-white border border-slate-200 shadow-2xl rounded-xl p-2 flex gap-1.5 z-50">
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
          title="Thread"
          className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors"
        >
          <MessageSquare className="w-4 h-4" />
        </button>

        <button
          onClick={() => onPinMessage(message.id)}
          title="Pin"
          className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors"
        >
          <Pin className="w-4 h-4" />
        </button>

        {onSaveMessage && (
          <button
            onClick={() => onSaveMessage(message.id)}
            title="Save for later"
            className="p-1.5 text-slate-500 hover:text-indigo-600 hover:bg-indigo-50 rounded-lg transition-colors"
          >
            <Bookmark className="w-4 h-4" />
          </button>
        )}

        {isAuthor && (
          <button
            onClick={() => setIsEditing(true)}
            title="Edit"
            className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors"
          >
            <Edit3 className="w-4 h-4" />
          </button>
        )}

        {(isAuthor || currentUser?.role === 'admin' || currentUser?.role === 'owner') && (
          <button
            onClick={() => onDeleteMessage(message.id)}
            title="Delete"
            className="p-1.5 text-rose-500 hover:text-rose-700 hover:bg-rose-50 rounded-lg transition-colors"
          >
            <Trash2 className="w-4 h-4" />
          </button>
        )}
      </div>
    </div>
  );
};
