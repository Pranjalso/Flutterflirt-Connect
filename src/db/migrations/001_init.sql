-- FlutterFlirt Connect - core schema
CREATE EXTENSION IF NOT EXISTS pgcrypto; -- gen_random_uuid()
CREATE EXTENSION IF NOT EXISTS citext; -- case-insensitive email

-- ---------- Users & sessions ----------
CREATE TABLE users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email citext UNIQUE NOT NULL,
  password_hash text NOT NULL,
  full_name text NOT NULL,
  display_name text,
  avatar_url text,
  title text,
  timezone text DEFAULT 'Asia/Kolkata',
  status_text text,
  status_emoji text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE refresh_tokens (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash text UNIQUE NOT NULL,
  user_agent text,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  revoked_at timestamptz
);
CREATE INDEX ON refresh_tokens(user_id);

-- ---------- Workspaces (one per customer organisation) ----------
CREATE TABLE workspaces (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  slug text UNIQUE NOT NULL,
  icon_url text,
  created_by uuid REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TYPE workspace_role AS ENUM ('owner','admin','member','guest');

CREATE TABLE workspace_members (
  workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role workspace_role NOT NULL DEFAULT 'member',
  joined_at timestamptz NOT NULL DEFAULT now(),
  deactivated_at timestamptz,
  PRIMARY KEY (workspace_id, user_id)
);
CREATE INDEX ON workspace_members(user_id);

CREATE TABLE invites (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  email citext,
  role workspace_role NOT NULL DEFAULT 'member',
  token_hash text UNIQUE NOT NULL,
  invited_by uuid REFERENCES users(id),
  expires_at timestamptz NOT NULL,
  accepted_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- ---------- Channels (public, private, DM, group DM) ----------
CREATE TYPE channel_type AS ENUM ('public','private','dm','group_dm');

CREATE TABLE channels (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  name text, -- NULL for DMs
  topic text,
  purpose text,
  type channel_type NOT NULL,
  dm_key text, -- sorted user ids, makes DMs unique
  is_archived boolean NOT NULL DEFAULT false,
  is_default boolean NOT NULL DEFAULT false, -- auto-join for new members (#general)
  created_by uuid REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (workspace_id, name),
  UNIQUE (workspace_id, dm_key)
);

CREATE TABLE channel_members (
  channel_id uuid NOT NULL REFERENCES channels(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  last_read_seq bigint NOT NULL DEFAULT 0, -- unread = channel.last_seq - last_read_seq
  notify text NOT NULL DEFAULT 'all' CHECK (notify IN ('all','mentions','none')),
  joined_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (channel_id, user_id)
);
CREATE INDEX ON channel_members(user_id);

-- Per-channel monotonically increasing sequence: cheap unread counts + gap-free sync
CREATE TABLE channel_counters (
  channel_id uuid PRIMARY KEY REFERENCES channels(id) ON DELETE CASCADE,
  last_seq bigint NOT NULL DEFAULT 0
);

-- ---------- Messages, threads, reactions ----------
CREATE TABLE messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  channel_id uuid NOT NULL REFERENCES channels(id) ON DELETE CASCADE,
  seq bigint NOT NULL,
  user_id uuid REFERENCES users(id), -- NULL for webhook/bot posts
  bot_name text,
  parent_id uuid REFERENCES messages(id) ON DELETE CASCADE, -- thread replies
  body text NOT NULL,
  mentions uuid[] NOT NULL DEFAULT '{}',
  reply_count int NOT NULL DEFAULT 0,
  last_reply_at timestamptz,
  edited_at timestamptz,
  deleted_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  search_tsv tsvector GENERATED ALWAYS AS (to_tsvector('simple', coalesce(body,''))) STORED,
  UNIQUE (channel_id, seq)
);

CREATE INDEX messages_channel_seq ON messages(channel_id, seq DESC) WHERE parent_id IS NULL;
CREATE INDEX messages_thread ON messages(parent_id, created_at) WHERE parent_id IS NOT NULL;
CREATE INDEX messages_search ON messages USING gin(search_tsv);
CREATE INDEX messages_mentions ON messages USING gin(mentions);

CREATE TABLE reactions (
  message_id uuid NOT NULL REFERENCES messages(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  emoji text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (message_id, user_id, emoji)
);

CREATE TABLE pins (
  channel_id uuid NOT NULL REFERENCES channels(id) ON DELETE CASCADE,
  message_id uuid NOT NULL REFERENCES messages(id) ON DELETE CASCADE,
  pinned_by uuid REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (channel_id, message_id)
);

-- ---------- Files ----------
CREATE TABLE files (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  uploader_id uuid REFERENCES users(id),
  message_id uuid REFERENCES messages(id) ON DELETE SET NULL,
  storage_key text UNIQUE NOT NULL,
  filename text NOT NULL,
  mime_type text NOT NULL,
  size_bytes bigint NOT NULL,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','ready')),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON files(message_id);

-- ---------- Integrations ----------
CREATE TABLE incoming_webhooks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  channel_id uuid NOT NULL REFERENCES channels(id) ON DELETE CASCADE,
  name text NOT NULL,
  token_hash text UNIQUE NOT NULL,
  created_by uuid REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now()
);

-- ---------- Notifications ----------
CREATE TABLE notifications (
  id bigserial PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  message_id uuid NOT NULL REFERENCES messages(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('mention','dm','thread_reply')),
  read_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON notifications(user_id, read_at, created_at DESC);

-- ---------- Audit ----------
CREATE TABLE audit_log (
  id bigserial PRIMARY KEY,
  workspace_id uuid REFERENCES workspaces(id) ON DELETE CASCADE,
  actor_id uuid REFERENCES users(id),
  action text NOT NULL,
  target text,
  meta jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
