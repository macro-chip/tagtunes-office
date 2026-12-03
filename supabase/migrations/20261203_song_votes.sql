-- Thumbs up / down on songs. One vote per person per song; kept after the queue is reset.
CREATE TABLE IF NOT EXISTS song_votes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  at timestamptz NOT NULL DEFAULT now(),
  room_id text,
  queue_item_id uuid,            -- null when the song came from the fill playlist
  track_uri text NOT NULL,
  track_name text,
  artist text,
  picked_by_id text,             -- who queued the song
  picked_by text,
  voter_id text NOT NULL,        -- slack:<id>
  voter_name text,
  vote smallint NOT NULL CHECK (vote IN (1, -1))
);
CREATE UNIQUE INDEX IF NOT EXISTS song_votes_item_voter ON song_votes (queue_item_id, voter_id) WHERE queue_item_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS song_votes_fill_voter ON song_votes (room_id, track_uri, voter_id) WHERE queue_item_id IS NULL;
CREATE INDEX IF NOT EXISTS song_votes_at_idx ON song_votes (at DESC);
ALTER TABLE song_votes ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.song_votes TO service_role;
