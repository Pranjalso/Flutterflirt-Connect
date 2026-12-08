import React, { useRef, useState } from 'react';
import { Send, Paperclip, X, FileText, Clock, AtSign } from 'lucide-react';
import { apiRequest } from '../api';

interface MessageComposerProps {
  workspaceId?: string;
  channelId?: string;
  channelName: string;
  usersMap?: Record<string, string>;
  onSendMessage: (body: string, fileIds?: string[]) => void;
  onTyping?: () => void;
  placeholder?: string;
}

export const MessageComposer: React.FC<MessageComposerProps> = ({
  workspaceId,
  channelId,
  channelName,
  usersMap = {},
  onSendMessage,
  onTyping,
  placeholder,
}) => {
  const [text, setText] = useState('');
  const [attachedFiles, setAttachedFiles] = useState<Array<{ id: string; name: string }>>([]);
  const [uploading, setUploading] = useState(false);
  const [showSchedule, setShowSchedule] = useState(false);
  const [scheduleAt, setScheduleAt] = useState('');
  const [scheduleNotice, setScheduleNotice] = useState<string | null>(null);
  const [mentionQuery, setMentionQuery] = useState<string | null>(null);
  const [pendingMentions, setPendingMentions] = useState<Record<string, string>>({});
  const fileInputRef = useRef<HTMLInputElement>(null);

  const memberEntries = Object.entries(usersMap).filter(([, name]) =>
    mentionQuery === null ? false : name.toLowerCase().includes(mentionQuery.toLowerCase())
  );

  const handleTextChange = (val: string) => {
    setText(val);
    const match = val.match(/@([a-zA-Z0-9_ ]{0,20})$/);
    if (match) {
      setMentionQuery(match[1]);
    } else {
      setMentionQuery(null);
    }
  };

  const insertMention = (userId: string, name: string) => {
    const label = `@${name}`;
    const replaced = text.replace(/@([a-zA-Z0-9_ ]{0,20})$/, `${label} `);
    setText(replaced);
    setPendingMentions((prev) => ({ ...prev, [label]: userId }));
    setMentionQuery(null);
  };

  const encodeMentions = (raw: string) => {
    let out = raw;
    for (const [label, id] of Object.entries(pendingMentions)) {
      out = out.split(label).join(`<@${id}>`);
    }
    return out;
  };

  const handleScheduleSend = async () => {
    if (!channelId || !text.trim() || !scheduleAt) return;
    try {
      await apiRequest(`/channels/${channelId}/schedule`, {
        method: 'POST',
        body: JSON.stringify({
          body: encodeMentions(text),
          send_at: new Date(scheduleAt).toISOString(),
        }),
      });
      setText('');
      setPendingMentions({});
      setShowSchedule(false);
      setScheduleAt('');
      setScheduleNotice('Message scheduled!');
      setTimeout(() => setScheduleNotice(null), 3000);
    } catch (err) {
      console.error('Failed to schedule:', err);
    }
  };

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

      // Direct PUT to upload URL, with automatic local-upload fallback if S3/MinIO is unavailable
      let uploadedToS3 = false;
      try {
        const putRes = await fetch(urlRes.upload_url, {
          method: 'PUT',
          body: file,
          headers: {
            'Content-Type': file.type || 'application/octet-stream',
          },
        });
        if (putRes.ok) {
          await apiRequest(`/files/${urlRes.file_id}/complete`, { method: 'POST' });
          uploadedToS3 = true;
        }
      } catch {
        // S3/MinIO unreachable — fall back to local-upload below
      }

      if (!uploadedToS3) {
        const apiBase = import.meta.env.VITE_API_URL || '/api/v1';
        const token = localStorage.getItem('ff_access_token');
        const localRes = await fetch(`${apiBase}/files/${urlRes.file_id}/local-upload`, {
          method: 'PUT',
          body: file,
          headers: {
            'Content-Type': file.type || 'application/octet-stream',
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
          },
        });
        if (!localRes.ok) throw new Error('Local file upload failed');
      }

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
        encodeMentions(text),
        attachedFiles.length > 0 ? attachedFiles.map((f) => f.id) : undefined
      );
      setText('');
      setPendingMentions({});
      setAttachedFiles([]);
    }
  };

  return (
    <div className="relative p-4 bg-[#F8FAFC] border-t border-slate-200">
      {/* @mention Autocomplete Popup */}
      {mentionQuery !== null && memberEntries.length > 0 && (
        <div className="absolute bottom-28 left-6 bg-white border border-slate-200 rounded-xl shadow-xl py-1.5 w-64 z-30 max-h-44 overflow-y-auto">
          <div className="px-3 py-1 text-[10px] font-bold uppercase text-slate-400">Mention teammate</div>
          {memberEntries.map(([id, name]) => (
            <button
              key={id}
              type="button"
              onClick={() => insertMention(id, name)}
              className="w-full text-left px-3 py-1.5 text-xs font-medium text-slate-800 hover:bg-indigo-50 hover:text-indigo-700 flex items-center gap-2 cursor-pointer"
            >
              <AtSign className="w-3.5 h-3.5 text-indigo-500" />
              <span>{name}</span>
            </button>
          ))}
        </div>
      )}

      {scheduleNotice && (
        <div className="mb-2 text-xs font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 px-3 py-1.5 rounded-lg inline-block">
          {scheduleNotice}
        </div>
      )}

      {showSchedule && (
        <div className="mb-2 p-3 bg-white border border-slate-200 rounded-xl flex flex-wrap items-center gap-2 shadow-sm">
          <span className="text-xs font-semibold text-slate-700">Schedule for:</span>
          <input
            type="datetime-local"
            value={scheduleAt}
            onChange={(e) => setScheduleAt(e.target.value)}
            className="px-2.5 py-1 border border-slate-200 rounded-lg text-xs"
          />
          <button
            type="button"
            onClick={handleScheduleSend}
            disabled={!text.trim() || !scheduleAt}
            className="px-3 py-1 bg-indigo-600 text-white text-xs font-semibold rounded-lg disabled:opacity-40 cursor-pointer"
          >
            Confirm Schedule
          </button>
          <button
            type="button"
            onClick={() => setShowSchedule(false)}
            className="text-xs text-slate-500 hover:text-slate-800 cursor-pointer"
          >
            Cancel
          </button>
        </div>
      )}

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
          onChange={(e) => handleTextChange(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder={placeholder || `Message #${channelName} (type @ to mention)`}
          className="w-full px-4 py-3 text-sm text-slate-800 placeholder-slate-400 focus:outline-none resize-none"
        />
        <div className="flex items-center justify-between px-3 py-2 bg-slate-50/80 border-t border-slate-100">
          <div className="flex items-center gap-1">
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
            {channelId && (
              <button
                type="button"
                onClick={() => setShowSchedule(!showSchedule)}
                title="Schedule Message"
                className="p-1.5 text-slate-400 hover:text-indigo-600 rounded-lg hover:bg-slate-200/60 transition-colors cursor-pointer"
              >
                <Clock className="w-4 h-4" />
              </button>
            )}
          </div>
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

