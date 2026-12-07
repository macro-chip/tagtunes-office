import { supabaseAdmin } from "@/lib/supabase";
import { getHostToken, spotifyFetch } from "@/lib/hostSpotify";
import { orderUpcoming } from "@/lib/order";
import type { QueueItem } from "@/types/queue";
import { fromQueueRows, logActivity } from "@/lib/activity";
import { pauseIfOnSpeaker, turnOff } from "@/lib/jukebox";
import { hoursFromRow, mayRun, describeHours } from "@/lib/hours";
import { sendAlert } from "@/lib/alerts";
import { getFillTracks, pickFillTrack } from "@/lib/fillPlaylist";
import { clearNowPlayingCache } from "@/lib/nowPlaying";

type Item = QueueItem & { enqueued?: boolean | null };

export type TickResult = {
  status: "ok" | "no-token" | "no-device" | "no-speaker" | "off" | "idle" | "error";
  action?: string;
  detail?: string;
};

// Moves a song that has started playing to the end of the position range, so played songs stay in play order.
// `startedAt` is when the song really started (the tick can notice up to a minute late).
async function markPlayed(roomId: string, id: string, startedAt?: string): Promise<number> {
  const { data: top } = await supabaseAdmin
    .from("queue_items")
    .select("position")
    .eq("room_id", roomId)
    .order("position", { ascending: false })
    .limit(1)
    .maybeSingle();
  const position = (top?.position ?? 0) + 1000;
  // Only the call that flips played=false -> true logs, so overlapping ticks can't double count.
  const { data: changed } = await supabaseAdmin
    .from("queue_items")
    .update({ played: true, enqueued: false, position })
    .eq("id", id)
    .eq("played", false)
    .select("*");
  await logActivity(...fromQueueRows(changed ?? [], "played", { at: startedAt }));
  return position;
}

// One pass of the jukebox brain. Safe to call as often as you like.
//  - the song now playing is marked as played
//  - the next song (fair order) is added to Spotify's own queue ahead of time, so songs change without a gap
//  - if nothing is playing, start the next song, or the shuffled fill playlist
export async function tick(roomId: string): Promise<TickResult> {
  const result = await runTick(roomId);
  await trackProblem(roomId, result).catch(() => {});
  return result;
}

const PROBLEM_AFTER_MS = 3 * 60_000; // a problem must last this long before anyone is told
const REALERT_MS = 60 * 60_000; // and we repeat at most once an hour

// Tells the office channel once when playback has been broken for a few minutes, and again when it recovers.
async function trackProblem(roomId: string, result: TickResult) {
  const broken = result.status === "error" || result.status === "no-token";
  const { data: r } = await supabaseAdmin
    .from("rooms")
    .select("problem, problem_since, problem_alerted_at")
    .eq("id", roomId)
    .maybeSingle();
  if (!r) return;

  if (!broken) {
    if (r.problem) {
      await supabaseAdmin.from("rooms").update({ problem: null, problem_since: null, problem_alerted_at: null }).eq("id", roomId);
      // "off" is the jukebox being switched off, not recovering: only say it's back when it really plays again.
      if (r.problem_alerted_at && result.status === "ok") await sendAlert("✅ The office jukebox is playing again.");
    }
    return;
  }

  const detail = result.status === "no-token" ? "The host's Spotify login has expired. The host needs to log in to the site again." : (result.detail ?? "Spotify is not responding.");
  const now = Date.now();
  const since = r.problem && r.problem_since ? new Date(r.problem_since).getTime() : now;
  if (!r.problem) {
    await supabaseAdmin.from("rooms").update({ problem: detail, problem_since: new Date(now).toISOString() }).eq("id", roomId);
    return;
  }
  const lastAlert = r.problem_alerted_at ? new Date(r.problem_alerted_at).getTime() : 0;
  if (now - since >= PROBLEM_AFTER_MS && now - lastAlert >= REALERT_MS) {
    await supabaseAdmin.from("rooms").update({ problem: detail, problem_alerted_at: new Date(now).toISOString() }).eq("id", roomId);
    await logActivity({ roomId, event: "jukebox", actor: "jukebox", note: `Playback problem: ${detail}` });
    await sendAlert(
      `⚠️ The office jukebox has stopped playing: ${detail}${result.status === "error" ? " Check the speaker is on and Spotify is open on it." : ""} (Admins: \`/jukebox off\` stops it.)`
    );
  }
}

async function runTick(roomId: string): Promise<TickResult> {
  const { data: room } = await supabaseAdmin
    .from("rooms")
    .select(
      "fallback_playlist_id, jukebox_enabled, speaker_device_id, last_playing_at, hours_enabled, hours_start, hours_end, hours_days, hours_override_until"
    )
    .eq("id", roomId)
    .maybeSingle();

  // Switched off: do not touch the host's Spotify at all.
  if (!room?.jukebox_enabled) return { status: "off", detail: "The jukebox is switched off." };

  // Outside office hours (and no admin override): stop the speaker and hand Spotify back.
  const hours = hoursFromRow(room);
  if (!mayRun(hours)) {
    await pauseIfOnSpeaker(roomId).catch(() => {});
    const note = `Office hours are over (${describeHours(hours)}), so the jukebox switched itself off.`;
    await turnOff(roomId, note);
    return { status: "off", detail: note };
  }
  if (!room.speaker_device_id) return { status: "no-speaker", detail: "Pick the speaker device in the player." };

  const token = await getHostToken(roomId);
  if (!token) return { status: "no-token", detail: "The host needs to log in again." };
  const { data: rows } = await supabaseAdmin.from("queue_items").select("*").eq("room_id", roomId);
  const items = (rows ?? []) as Item[];

  const stateRes = await spotifyFetch(token, "/me/player");
  const state = stateRes.status === 200 ? await stateRes.json() : null;
  const current = state?.item ?? null;

  // Hand back as soon as someone takes Spotify elsewhere or the speaker is stopped/disconnected,
  // so the jukebox never grabs the host's personal listening.
  const onSpeaker = state?.device?.id === room.speaker_device_id;
  const recentlyPlaying = !!room.last_playing_at && Date.now() - new Date(room.last_playing_at).getTime() < 30 * 60_000;
  if (state?.device && !onSpeaker) {
    const note = `Handed back: Spotify moved to ${state.device.name}, so the jukebox switched itself off.`;
    await turnOff(roomId, note);
    return { status: "off", detail: note };
  }
  if (!state?.device && recentlyPlaying) {
    const note = "Handed back: the speaker was disconnected or stopped, so the jukebox switched itself off.";
    await turnOff(roomId, note);
    return { status: "off", detail: note };
  }
  if (state?.is_playing) {
    await supabaseAdmin.from("rooms").update({ last_playing_at: new Date().toISOString() }).eq("id", roomId);
  }

  // 1. Whatever is playing now has started, so it's "played".
  if (current) {
    const hit = items.find((i) => !i.played && i.track_uri === current.uri);
    if (hit) {
      const startedAt = new Date(Date.now() - (state?.progress_ms ?? 0)).toISOString();
      hit.position = await markPlayed(roomId, hit.id, startedAt);
      hit.played = true;
      hit.enqueued = false;
    }
  }

  const next = orderUpcoming(items)[0];
  const waiting = items.find((i) => !i.played && i.enqueued);
  const idle = !state || !current || (!state.is_playing && (state.progress_ms ?? 0) < 1500);

  // 2. Nothing playing: start something.
  if (idle) {
    const target = waiting ?? next;
    if (!target && !room?.fallback_playlist_id) return { status: "idle" };

    // Only ever the chosen speaker, never whatever device happens to be active.
    const deviceId = room.speaker_device_id;

    if (target) {
      const r = await spotifyFetch(token, `/me/player/play?device_id=${deviceId}`, {
        method: "PUT",
        body: JSON.stringify({ uris: [target.track_uri] }),
      });
      if (!r.ok) return { status: "error", detail: `Spotify play failed (${r.status})` };
      await markPlayed(roomId, target.id);
      await supabaseAdmin.from("rooms").update({ last_playing_at: new Date().toISOString() }).eq("id", roomId);
      return { status: "ok", action: `started ${target.track_name}` };
    }

    // Play one chosen track from the fill playlist, never the playlist as a context.
    const fill = await startFillTrack(roomId, token, deviceId, room.fallback_playlist_id, current?.uri);
    if (fill.status !== "ok") return fill;
    return { status: "ok", action: "started a fill song" };
  }

  // 3. Something is playing. If people have songs waiting, line up exactly one in Spotify's queue so it
  //    starts when the current song ends. A fill song is never cut short for a queued one.
  if (next || waiting) {
    if (next && !waiting) {
      const r = await spotifyFetch(token, `/me/player/queue?uri=${encodeURIComponent(next.track_uri)}`, {
        method: "POST",
      });
      if (!r.ok) return { status: "error", detail: `Spotify queue failed (${r.status})` };
      await supabaseAdmin.from("queue_items").update({ enqueued: true }).eq("id", next.id);
      return { status: "ok", action: `queued next: ${next.track_name}` };
    }
    return { status: "ok" };
  }

  // 4. Nothing queued. Whatever is playing must be a queue pick or a fill playlist song. If it's neither
  //    (Spotify autoplay, an old playlist, something left on the speaker), replace it with a fill song.
  if (current && state?.is_playing && room.fallback_playlist_id) {
    const lastPlayed = items.filter((i) => i.played).sort((a, b) => b.position - a.position)[0];
    const fromQueue = !!lastPlayed && lastPlayed.track_uri === current.uri;
    if (!fromQueue) {
      const uris = await getFillTracks(token, room.fallback_playlist_id);
      // Don't fail silently: if we can't read the playlist we can't tell what belongs in it.
      if (!uris) {
        console.error("fill playlist unreadable", room.fallback_playlist_id);
        return { status: "error", detail: "Couldn't read the fill playlist from Spotify (the host may need to log in again), so stray songs can't be replaced." };
      }
      const inFill =!!uris && (uris.includes(current.uri) || (!!current.linked_from?.uri && uris.includes(current.linked_from.uri)));
      if (uris && !inFill) {
        const fill = await startFillTrack(roomId, token, room.speaker_device_id, room.fallback_playlist_id, current.uri);
        if (fill.status !== "ok") return fill;
        return { status: "ok", action: `replaced ${current.name}, which isn't in the fill playlist` };
      }
    }
  }

  return { status: "ok" };
}

// Starts one random song from the fill playlist on the speaker.
async function startFillTrack(
  roomId: string,
  token: string,
  deviceId: string,
  playlistId: string,
  currentUri?: string | null
): Promise<TickResult> {
  const uris = await getFillTracks(token, playlistId);
  if (!uris) return { status: "error", detail: "Couldn't read the fill playlist from Spotify." };
  const uri = pickFillTrack(roomId, uris, currentUri);
  if (!uri) return { status: "error", detail: "The fill playlist has no playable songs." };
  const r = await spotifyFetch(token, `/me/player/play?device_id=${deviceId}`, {
    method: "PUT",
    body: JSON.stringify({ uris: [uri] }),
  });
  if (!r.ok) return { status: "error", detail: `Spotify play failed (${r.status})` };
  await supabaseAdmin.from("rooms").update({ last_playing_at: new Date().toISOString() }).eq("id", roomId);
  return { status: "ok" };
}

// Skips whatever is playing right now and starts the next thing straight away (no wait for the next tick).
export async function skipCurrent(roomId: string, by?: string): Promise<boolean> {
  const { data: room } = await supabaseAdmin
    .from("rooms")
    .select("jukebox_enabled, speaker_device_id, fallback_playlist_id")
    .eq("id", roomId)
    .maybeSingle();
  if (!room?.jukebox_enabled) return false;
  const token = await getHostToken(roomId);
  if (!token) return false;

  // Note who picked the song being skipped, for the history.
  const stateRes = await spotifyFetch(token, "/me/player");
  const current = stateRes.status === 200 ? (await stateRes.json())?.item : null;

  // What comes next: a song already lined up in Spotify's queue (Spotify's own "next" plays it), else the
  // next person's pick, else a fill song. Fill songs play one at a time, so Spotify has no "next" for them.
  const { data: rows } = await supabaseAdmin.from("queue_items").select("*").eq("room_id", roomId);
  const items = (rows ?? []) as Item[];
  const waiting = items.find((i) => !i.played && i.enqueued);
  const next = waiting ? undefined : orderUpcoming(items)[0];

  let ok: boolean;
  if (!waiting && room.speaker_device_id && next) {
    const r = await spotifyFetch(token, `/me/player/play?device_id=${room.speaker_device_id}`, {
      method: "PUT",
      body: JSON.stringify({ uris: [next.track_uri] }),
    });
    ok = r.ok;
    if (ok) await markPlayed(roomId, next.id);
  } else if (!waiting && room.speaker_device_id && room.fallback_playlist_id) {
    ok = (await startFillTrack(roomId, token, room.speaker_device_id, room.fallback_playlist_id, current?.uri)).status === "ok";
  } else {
    ok = (await spotifyFetch(token, "/me/player/next", { method: "POST" })).ok;
  }
  clearNowPlayingCache(roomId);

  const r = { ok };
  if (r.ok && current) {
    const { data: picked } = await supabaseAdmin
      .from("queue_items")
      .select("*")
      .eq("room_id", roomId)
      .eq("track_uri", current.uri)
      .eq("played", true)
      .order("position", { ascending: false })
      .limit(1);
    if (picked?.length) await logActivity(...fromQueueRows(picked, "skipped", { actor: by ?? "host" }));
    else
      await logActivity({
        roomId,
        event: "skipped",
        trackUri: current.uri,
        trackName: current.name,
        artist: current.artists?.map((a: { name: string }) => a.name).join(", "),
        actor: by ?? "host",
        note: "fill playlist",
      });
  }
  return r.ok;
}
