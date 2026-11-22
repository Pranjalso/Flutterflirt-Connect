import React, { useState } from 'react';
import { Send, Paperclip } from 'lucide-react';

interface MessageComposerProps {
  channelName: string;
  onSendMessage: (body: string) => void;
  onTyping?: () => void;
  placeholder?: string;
}

export const MessageComposer: React.FC<MessageComposerProps> = ({
  channelName,
  onSendMessage,
  onTyping,
  placeholder,
}) => {
  const [text, setText] = useState('');

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSubmit();
    } else {
      onTyping?.();
    }
  };

  const handleSubmit = () => {
    if (text.trim()) {
      onSendMessage(text);
      setText('');
    }
  };

  return (
    <div className="p-4 bg-[#F8FAFC] border-t border-slate-200">
      <div className="bg-white border border-slate-200 rounded-2xl shadow-sm focus-within:border-indigo-500 focus-within:ring-2 focus-within:ring-indigo-500/20 transition-all overflow-hidden">
        <textarea
          rows={2}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder={placeholder || `Message #${channelName}`}
          className="w-full px-4 py-3 text-sm text-slate-800 placeholder-slate-400 focus:outline-none resize-none"
        />
        <div className="flex items-center justify-between px-3 py-2 bg-slate-50/80 border-t border-slate-100">
          <button
            type="button"
            title="Attach File"
            className="p-1.5 text-slate-400 hover:text-slate-600 rounded-lg hover:bg-slate-200/60 transition-colors"
          >
            <Paperclip className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={handleSubmit}
            disabled={!text.trim()}
            className="bg-indigo-600 hover:bg-indigo-700 active:scale-95 text-white p-2 rounded-xl disabled:opacity-40 transition-all cursor-pointer shadow-sm shadow-indigo-600/30"
          >
            <Send className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );
};
