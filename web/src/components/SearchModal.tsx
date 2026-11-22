import React, { useState } from 'react';
import { Search, X, MessageSquare, Hash } from 'lucide-react';
import { apiRequest } from '../api';

interface SearchModalProps {
  workspaceId: string;
  onClose: () => void;
  onSelectMessage?: (message: any) => void;
}

export const SearchModal: React.FC<SearchModalProps> = ({
  workspaceId,
  onClose,
  onSelectMessage,
}) => {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!query.trim()) return;

    setLoading(true);
    try {
      const res = await apiRequest<{ results: any[] }>(
        `/workspaces/${workspaceId}/search?q=${encodeURIComponent(query)}`
      );
      setResults(res.results || []);
    } catch (err) {
      console.error('Search error:', err);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-black/60 flex items-start justify-center pt-20 p-4 z-50">
      <div className="bg-white rounded-xl shadow-2xl max-w-2xl w-full overflow-hidden border border-gray-200">
        <form onSubmit={handleSearch} className="flex items-center gap-3 px-4 py-3 border-b border-gray-200">
          <Search className="w-5 h-5 text-gray-400" />
          <input
            type="text"
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search messages, channels, or words..."
            className="flex-1 text-sm text-gray-800 placeholder-gray-400 focus:outline-none"
          />
          <button
            type="button"
            onClick={onClose}
            className="p-1 text-gray-400 hover:text-gray-600 rounded-md"
          >
            <X className="w-5 h-5" />
          </button>
        </form>

        <div className="max-h-96 overflow-y-auto divide-y divide-gray-100 p-2">
          {loading && (
            <div className="p-8 text-center text-sm text-gray-400">Searching messages...</div>
          )}

          {!loading && results.length === 0 && query && (
            <div className="p-8 text-center text-sm text-gray-500">
              No results found for "<span className="font-semibold">{query}</span>"
            </div>
          )}

          {!loading && results.map((item) => (
            <div
              key={item.id}
              onClick={() => onSelectMessage?.(item)}
              className="p-3 hover:bg-gray-50 rounded-lg cursor-pointer transition-colors"
            >
              <div className="flex items-center gap-2 mb-1 text-xs text-gray-500">
                <span className="font-semibold text-gray-800 flex items-center gap-1">
                  <Hash className="w-3.5 h-3.5 text-gray-400" />
                  {item.channel_name}
                </span>
                <span>•</span>
                <span>{item.author_name}</span>
                <span>•</span>
                <span>{new Date(item.created_at).toLocaleDateString()}</span>
              </div>
              <div
                className="text-sm text-gray-700 leading-snug"
                dangerouslySetInnerHTML={{ __html: item.snippet || item.body }}
              />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
