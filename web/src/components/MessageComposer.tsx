import React, { useRef, useState } from 'react';
import { Send, Paperclip, X, FileText } from 'lucide-react';
import { apiRequest } from '../api';

interface MessageComposerProps {
  workspaceId?: string;
  channelName: string;
  onSendMessage: (body: string, fileIds?: string[]) => void;
  onTyping?: () => void;
  placeholder?: string;
}

export const MessageComposer: React.FC<MessageComposerProps> = ({
  workspaceId,
  channelName,
  onSendMessage,
  onTyping,
  placeholder,
}) => {
  const [text, setText] = useState('');
  const [attachedFiles, setAttachedFiles] = useState<Array<{ id: string; name: string }>>([]);
  const [uploading, setUploading] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSubmit();
    } else {
      onTyping?.();
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !workspaceId) return;

    setUploading(true);
    try {
      const urlRes = await apiRequest<{ file_id: string; upload_url: string }>('/files/upload-url', {
        method: 'POST',
        body: JSON.stringify({
          workspace_id: workspaceId,
          filename: file.name,
          mime_type: file.type || 'application/octet-stream',
          size_bytes: file.size,
        }),
      });

      // Direct PUT to upload URL
      await fetch(urlRes.upload_url, {
        method: 'PUT',
        body: file,
        headers: {
          'Content-Type': file.type || 'application/octet-stream',
        },
      }).catch(() => {});

      // Complete upload
      await apiRequest(`/files/${urlRes.file_id}/complete`, { method: 'POST' }).catch(() => {});

      setAttachedFiles((prev) => [...prev, { id: urlRes.file_id, name: file.name }]);
    } catch (err: any) {
      console.error('File upload failed:', err);
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const removeFile = (id: string) => {
    setAttachedFiles((prev) => prev.filter((f) => f.id !== id));
  };

  const handleSubmit = () => {
    if (text.trim() || attachedFiles.length > 0) {
      onSendMessage(
        text,
        attachedFiles.length > 0 ? attachedFiles.map((f) => f.id) : undefined
      );
      setText('');
      setAttachedFiles([]);
    }
  };

  return (
    <div className="p-4 bg-[#F8FAFC] border-t border-slate-200">
      {/* Attached file badges */}
      {attachedFiles.length > 0 && (
        <div className="flex flex-wrap gap-2 mb-2">
          {attachedFiles.map((f) => (
            <div
              key={f.id}
              className="inline-flex items-center gap-1.5 px-3 py-1 bg-white border border-slate-200 rounded-xl text-xs text-slate-700 shadow-sm"
            >
              <FileText className="w-3.5 h-3.5 text-indigo-500" />
              <span className="font-medium truncate max-w-xs">{f.name}</span>
              <button
                type="button"
                onClick={() => removeFile(f.id)}
                className="text-slate-400 hover:text-rose-500 ml-1"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          ))}
        </div>
      )}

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
          <input
            type="file"
            ref={fileInputRef}
            onChange={handleFileChange}
            className="hidden"
          />
          <button
            type="button"
            disabled={uploading}
            onClick={() => fileInputRef.current?.click()}
            title="Attach File"
            className="p-1.5 text-slate-400 hover:text-slate-600 rounded-lg hover:bg-slate-200/60 transition-colors disabled:opacity-50 cursor-pointer"
          >
            <Paperclip className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={handleSubmit}
            disabled={!text.trim() && attachedFiles.length === 0}
            className="bg-indigo-600 hover:bg-indigo-700 active:scale-95 text-white p-2 rounded-xl disabled:opacity-40 transition-all cursor-pointer shadow-sm shadow-indigo-600/30"
          >
            <Send className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );
};

