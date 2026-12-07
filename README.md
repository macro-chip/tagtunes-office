# 🎵 TagTunes   [[Website]]( https://tag-tunes.vercel.app/)

A collaborative music queue for groups. The host creates a room, shares a link, and everyone adds songs together in real time.

> **⚠️ Currently in Spotify Development Mode** — only approved testers can log in as host. If you haven't been added as a tester, you can still join any room as a guest and add songs to the queue. [Test link](https://tag-tunes.vercel.app/RJVXC1) (my link).

---

## Features

- Host creates a room and shares a link — guests join instantly, no Spotify account needed
- Everyone can search for songs and add them to the shared queue
- Queue syncs live across all browsers via Supabase Realtime
- Music plays in the host's browser via the Spotify Web Playback SDK
- Host controls play / pause / skip; guests can vote to skip

## Stack

Next.js · React · TypeScript · Tailwind · NextAuth · Supabase · Spotify Web Playback SDK · Vercel

## Running locally

```bash
git clone https://github.com/yourusername/tagtunes
cd tagtunes
npm install
```

You'll need a Spotify Developer app, a Supabase project, and ngrok (the SDK requires HTTPS locally). Copy `.env.local.example` to `.env.local` and fill in your keys.

> The host must have Spotify Premium. Guests need no account at all.

### Code to setup supabase tables
```sql
CREATE TABLE rooms (
  id text PRIMARY KEY,
  host_id text,
  name text,
  access_token text,
  created_at timestamp DEFAULT now()
);

CREATE TABLE queue_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  room_id text REFERENCES rooms(id) ON DELETE CASCADE,
  track_uri text,
  track_name text,
  artist text,
  added_by text,
  position integer,
  played boolean DEFAULT false,
  votes integer DEFAULT 0,
  album_image text,
  created_at timestamp DEFAULT now()
);

ALTER TABLE queue_items REPLICA IDENTITY FULL;

ALTER TABLE queue_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE rooms ENABLE ROW LEVEL SECURITY;

ALTER PUBLICATION supabase_realtime ADD TABLE queue_items;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.rooms TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.queue_items TO service_role;

CREATE POLICY "public read queue_items" ON queue_items FOR SELECT USING (true);
```


---

## Office jukebox additions (MacroActive fork)

- **Permanent room:** set `OFFICE_ROOM_CODE` (e.g. `AUCKLAND`) and the join link is always `/<code>`. The host logs in once from the home page; the room then persists.
- **Per-person limit:** each person (Slack user or device) can have `max_per_user` songs waiting at once (default 3, host-adjustable in Settings). The same song can't be queued twice. The host is exempt.
- **Fill playlist:** the host sets a Spotify playlist in Settings; it plays shuffled whenever the queue is empty. The host must log in again after this feature is deployed so Spotify grants playlist access.
- **Reset queue:** host-only button on the Queue tab clears every song.
- **Slack `/jukebox <song>`:** shows 5 results with buttons; the pick is queued and announced in the channel. Create the app from `slack-app-manifest.yml`, then set `SLACK_SIGNING_SECRET`.
- Search uses an app-level Spotify token, so it doesn't break when the host's own token expires.
- Run `supabase/migrations/*.sql` in the Supabase SQL editor before deploying.
- **Guest sign-in (required):** guests must sign in before they can search, queue or vote, with Slack ("Sign in with Slack", limited to the workspace in `SLACK_TEAM_ID`). Their name and identity come from the login, never from the request. A Slack sign-in uses the same user id as the `/jukebox` command, so limits and timeouts apply the same everywhere. Add `https://<your-host>/api/auth/callback/slack` as a redirect URL in the Slack app.
- **Host Slack link:** in Host Settings the host can connect their Slack account to their Spotify host login (`/api/link-slack`). Songs they queue from the host screen then carry their Slack name and id, so no second browser tab is needed. Add `https://<your-host>/api/link-slack` as a redirect URL in the Slack app. Logging in as host again drops the link; connect it again.
