-- Jukebox on/off switch and the one speaker device it is allowed to control.
-- Default is OFF so it never touches Spotify until the host starts it.
ALTER TABLE rooms ADD COLUMN IF NOT EXISTS jukebox_enabled boolean DEFAULT false;
ALTER TABLE rooms ADD COLUMN IF NOT EXISTS speaker_device_id text;
ALTER TABLE rooms ADD COLUMN IF NOT EXISTS last_playing_at timestamptz;
ALTER TABLE rooms ADD COLUMN IF NOT EXISTS jukebox_note text;
