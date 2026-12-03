-- Server-driven playback through the Spotify app (Spotify Connect).
ALTER TABLE rooms ADD COLUMN IF NOT EXISTS refresh_token text;
ALTER TABLE rooms ADD COLUMN IF NOT EXISTS token_expires_at bigint;
ALTER TABLE queue_items ADD COLUMN IF NOT EXISTS enqueued boolean DEFAULT false;

-- Slack timeouts: people who are blocked from queueing until a given time.
CREATE TABLE IF NOT EXISTS blocked_users (
  user_id text PRIMARY KEY,
  until timestamptz NOT NULL,
  blocked_by text,
  created_at timestamptz DEFAULT now()
);
ALTER TABLE blocked_users ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.blocked_users TO service_role;
