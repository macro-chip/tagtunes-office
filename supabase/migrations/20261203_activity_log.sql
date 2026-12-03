-- Append-only history of who queued/played what and when (kept even when the queue is reset).
CREATE TABLE IF NOT EXISTS activity_log (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  at timestamptz NOT NULL DEFAULT now(),
  room_id text,
  event text NOT NULL,          -- queued | played | skipped | removed | timeout | untimeout
  user_id text,                 -- the person the event is about: slack:<id>
  user_name text,
  track_uri text,
  track_name text,
  artist text,
  actor text,                   -- who did it, for admin actions (skip, remove, timeout)
  note text
);
CREATE INDEX IF NOT EXISTS activity_log_at_idx ON activity_log (at DESC);
CREATE INDEX IF NOT EXISTS activity_log_user_idx ON activity_log (user_id, at DESC);
ALTER TABLE activity_log ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT ON public.activity_log TO service_role;
