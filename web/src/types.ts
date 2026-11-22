export interface User {
  id: string;
  email: string;
  full_name: string;
  display_name?: string | null;
  avatar_url?: string | null;
  title?: string | null;
  timezone?: string;
  status_text?: string | null;
  status_emoji?: string | null;
  presence?: 'active' | 'away' | 'offline';
  role?: 'owner' | 'admin' | 'member' | 'guest';
}

export interface Workspace {
  id: string;
  name: string;
  slug: string;
  icon_url?: string | null;
  my_role?: 'owner' | 'admin' | 'member' | 'guest';
  role?: 'owner' | 'admin' | 'member' | 'guest';
}

export interface Channel {
  id: string;
  workspace_id: string;
  name: string | null;
  topic?: string | null;
  purpose?: string | null;
  type: 'public' | 'private' | 'dm' | 'group_dm';
  is_archived: boolean;
  unread?: number;
  mention_count?: number;
  dm_users?: Array<{ id: string; full_name: string; avatar_url: string | null }>;
}

export interface Reaction {
  emoji: string;
  count: number;
  users: string[];
}

export interface FileAttachment {
  id: string;
  filename: string;
  mime_type: string;
  size_bytes: number;
}

export interface Message {
  id: string;
  channel_id: string;
  seq: number;
  user_id: string | null;
  bot_name?: string | null;
  parent_id?: string | null;
  body: string;
  mentions: string[];
  reply_count: number;
  last_reply_at?: string | null;
  edited_at?: string | null;
  created_at: string;
  author_name?: string | null;
  author_display?: string | null;
  author_avatar?: string | null;
  reactions?: Reaction[];
  files?: FileAttachment[];
}

export interface NotificationItem {
  id: number;
  kind: 'mention' | 'dm' | 'thread_reply';
  read_at: string | null;
  created_at: string;
  message_id: string;
  channel_id: string;
  body: string;
  author_name: string;
}
