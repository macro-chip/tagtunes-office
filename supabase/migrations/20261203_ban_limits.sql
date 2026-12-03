-- Permanent bans (a block with no end) and per-person song limits.
ALTER TABLE blocked_users ADD COLUMN IF NOT EXISTS permanent boolean DEFAULT false;

CREATE TABLE IF NOT EXISTS user_limits (
  user_id text PRIMARY KEY,
  max_per_user int NOT NULL CHECK (max_per_user BETWEEN 1 AND 50),
  set_by text,
  created_at timestamptz DEFAULT now()
);
ALTER TABLE user_limits ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.user_limits TO service_role;
