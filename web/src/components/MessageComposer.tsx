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
    <div className="p-4 border-t border-gray-200 bg-white">
      <div className="border border-gray-300 rounded-xl focus-within:border-gray-400 focus-within:ring-1 focus-within:ring-gray-300 shadow-sm overflow-hidden">
        <textarea
          rows={2}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder={placeholder || `Message #${channelName}`}
          className="w-full px-3.5 py-2.5 text-sm text-gray-900 placeholder-gray-400 focus:outline-none resize-none"
        />
        <div className="flex items-center justify-between px-3 py-2 bg-gray-50/70 border-t border-gray-100">
          <div className="flex items-center gap-1">
            <button
              type="button"
              title="Attach File"
              className="p-1.5 text-gray-400 hover:text-gray-600 rounded-md hover:bg-gray-200/60"
            >
              <Paperclip className="w-4 h-4" />
            </button>
          </div>
          <button
            type="button"
            onClick={handleSubmit}
            disabled={!text.trim()}
            className="bg-[#007a5a] hover:bg-[#148567] text-white p-1.5 rounded-lg disabled:opacity-30 transition-all cursor-pointer shadow-sm"
          >
            <Send className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );
};
