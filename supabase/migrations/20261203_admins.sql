-- Slack admins managed from the site (the SLACK_ADMIN_IDS env var stays as permanent admins).
CREATE TABLE IF NOT EXISTS admins (
  user_id text PRIMARY KEY,      -- slack:<id>
  name text,
  added_by text,
  created_at timestamptz DEFAULT now()
);
ALTER TABLE admins ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.admins TO service_role;
