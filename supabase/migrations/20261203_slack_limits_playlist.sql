-- Per-person queue limit, fallback playlist, and a stable identity for each queued song.
ALTER TABLE rooms ADD COLUMN IF NOT EXISTS max_per_user integer DEFAULT 3;
ALTER TABLE rooms ADD COLUMN IF NOT EXISTS fallback_playlist_id text;
ALTER TABLE queue_items ADD COLUMN IF NOT EXISTS added_by_id text;
