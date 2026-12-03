-- Office hours: the jukebox switches itself off outside these times (NZ time).
ALTER TABLE rooms ADD COLUMN IF NOT EXISTS hours_enabled boolean DEFAULT true;
ALTER TABLE rooms ADD COLUMN IF NOT EXISTS hours_start text DEFAULT '08:30';
ALTER TABLE rooms ADD COLUMN IF NOT EXISTS hours_end text DEFAULT '17:30';
ALTER TABLE rooms ADD COLUMN IF NOT EXISTS hours_days int[] DEFAULT '{1,2,3,4,5}';
-- Set when an admin switches the jukebox on outside office hours: it may run until then.
ALTER TABLE rooms ADD COLUMN IF NOT EXISTS hours_override_until timestamptz;
-- Playback problem tracking, so the host is alerted once per incident.
ALTER TABLE rooms ADD COLUMN IF NOT EXISTS problem text;
ALTER TABLE rooms ADD COLUMN IF NOT EXISTS problem_since timestamptz;
ALTER TABLE rooms ADD COLUMN IF NOT EXISTS problem_alerted_at timestamptz;
