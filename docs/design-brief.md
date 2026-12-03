# Claude Design brief: Office Jukebox

Copy everything below the line into Claude Design.

---

Redesign the UI of "Office Jukebox", a small internal web app that lets everyone in our office queue songs for one shared speaker. Make it look polished and feel effortless on phones, tablets and desktop. This is a visual and UX redesign only: keep every feature and every behaviour listed here, and don't invent new backend features.

## Who uses it
1. **Staff (about 90% of use, almost all on phones).** There are no anonymous guests: only people in our company Slack workspace can use it. Staff open a permanent link (`/AUCKLAND`), sign in with Slack, search for a song, add it, then glance at what's playing and vote. They want to do this in under 10 seconds, one-handed, while at their desk.
2. **The host/admin (desktop or tablet).** One person runs the room: sees what's playing, controls playback, removes songs, manages people (timeouts, bans, personal song limits, admins) and sets the fill playlist and the songs-per-person limit.
3. **HR/host reading the report (desktop).** Reviews who queued, played, skipped and was blocked, filters by date and person, and exports CSV.
4. **Optional wall/TV display** shown on the office screen: a big now-playing view with a QR code to the join link. Design this as a bonus screen.

## Brand and feel
- Friendly, modern, a little playful: it's a music app for a workplace, not enterprise software.
- Keep the current dark theme (near-black background, zinc greys, green accent for "playing/primary", red for thumbs-down/danger). Refine it into a consistent design system: spacing scale, type scale, radii, elevation, one accent colour. Also provide a light theme if it comes cheap.
- Album art should do a lot of the visual work (large on Now Playing, small in lists).
- Do not use any real logo or third-party branding.

## Screens to design (mobile 390px first, then tablet 768px and desktop 1280px)

### 1. Landing (`/`)
Two choices: "Join the room" (enter a room code, then sign in with Slack) and "Host a room" (Spotify login, for the host only). Most people use the permanent link, so this is rarely seen: keep it simple. Never call anyone a "guest".

### 2. Staff room (`/[roomCode]`)
- Header: room code, "Hosted by …", signed-in name with "Not you?" sign out.
- **Signed-out state:** a clear, friendly "Sign in with Slack to join" card for staff. Slack is the only way in (no email, no anonymous use), and nobody can see or queue anything until they've signed in. Say plainly that we show who picked each song and keep a play history.
- **Tabs: Queue and Search** (bottom tab bar on mobile, side-by-side panels on desktop).
- **Now Playing card:** album art, title, artist, "picked by Alex" or "fill playlist", playing/paused indicator, progress bar, and 👍/👎 buttons with counts.
- **Up next list:** position number, art, title, artist, "picked by", 👍/👎 with counts. A person can't vote on their own song (show those buttons disabled, with a tooltip or hint). Empty state: "Nothing queued, the fill playlist is playing."
- **Search:** search field, results with art/title/artist and an "Add" button. States: idle, loading, no results, added (brief confirmation), and every error the server can return, shown in friendly words: "You already have 10 songs waiting", "That song is already in the queue", "You're on a timeout until 3:40 pm", "You've been blocked from queueing", "Please sign in".
- Show the person's own songs waiting vs their limit ("3 of 10 queued") somewhere unobtrusive.

### 3. Host room (same URL when logged in with Spotify as host)
Tabs: **Search, Queue, People, Settings.**
- **Queue tab:** Now Playing with votes, the up-next list with per-row Delete, a "Reset queue" button with a two-tap confirm, and a **player control panel** (play/pause, previous/next, volume slider, a speaker/device picker, and a clear status such as "Waiting for the speaker. Open Spotify on the speaker device." or "Spotify login expired").
- **People tab:** a "add an admin by Slack member ID" box, then one card per person: name, an Admin tag, status (Banned / Timeout until …, or limit), a timeout duration dropdown (15 min, 1 h, 4 h, 24 h) with Timeout, Ban (two-tap confirm), Unban / End timeout, Make admin / Remove admin (two-tap), and a personal limit input with Set and Reset. Admins set in Vercel show "Set in Vercel" with no remove button. Make this scannable when there are 50 people: add search/filter and keep actions tidy (an overflow menu is fine).
- **Settings tab:** fill playlist (paste a Spotify link), songs-per-person limit, and a link to the report.
- Destructive actions (ban, reset) should look clearly different from routine ones.

### 4. Report (`/report`, host only)
Desktop-first but must work on mobile. Filters (from, to, person), "Update", "Download CSV". Three views: **By person** (queued, played, skipped, removed, timeouts/bans, 👍 and 👎 received on their picks; click a row to filter), **Song votes** (song, picked by, 👍, 👎, with its own CSV link), and **Every event** (a timeline table: when, event, person, song, done by, note). Colour-code event types (queued, played, skipped, removed, timeout, ban). Include an empty state and a visible note that it contains staff names and is confidential. On mobile, turn the tables into cards.

### 5. Wall display (new, bonus)
Full-screen, readable from 5 metres: huge album art, title, artist, who picked it, an up-next strip (next 3), and a QR code plus the short URL to join. No controls. Auto-updates.

### 6. System states for every screen
Loading skeletons, empty, offline/error toasts, and an "expired session, please sign in again" prompt.

## Interaction and quality requirements
- **Mobile first:** thumb-reachable primary actions, tap targets at least 44px, bottom navigation, no horizontal scroll, safe-area padding for notched phones, sticky mini now-playing bar when scrolling the queue.
- **Desktop/tablet:** use the width. For example staff see Now Playing and Search/Queue side by side, and the host sees queue, player and people in a dashboard layout.
- Optimistic, instant-feeling vote and add actions with subtle motion (a short "added to queue" animation, a progress bar that animates). Respect reduced-motion.
- Accessibility: WCAG AA contrast, visible focus rings, proper labels for icon buttons, don't rely on colour alone for thumbs state, full keyboard use on desktop.
- Plain, friendly microcopy. Error messages say what happened and what to do.

## Technical constraints (so the output can be dropped in)
- Next.js (App Router), React, TypeScript, Tailwind CSS. Deliver Tailwind-based components, not a different styling system. Use design tokens as Tailwind theme values.
- Keep the existing component boundaries where sensible: `Landing`, `GuestJoin` (the room-code entry), `GuestRoom` (the staff room), `GuestSignIn` (the Slack sign-in card), `SongSearch`, `QueueList`, `NowPlaying`, `VoteButtons`, `HostRoom`, `HostPlayer`, `HostPeople`, `HostSettings`, and the `/report` page. Don't change props that carry data or any API calls: restyle and restructure the markup only.
- No new dependencies unless there's a strong reason (a QR code library for the wall display is acceptable).

## What to deliver
1. A short design-system spec: colours, type, spacing, radii, components, states.
2. Each screen above at mobile, tablet and desktop widths.
3. A component list with all states (default, hover, focus, disabled, loading, error).
4. Notes on any place where the current behaviour makes good design hard, so we can decide whether to change it.
