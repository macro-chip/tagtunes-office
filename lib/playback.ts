import { supabaseAdmin } from "@/lib/supabase";
import { getHostToken, spotifyFetch } from "@/lib/hostSpotify";
import { orderUpcoming } from "@/lib/order";
import type { QueueItem } from "@/types/queue";
import { fromQueueRows, logActivity } from "@/lib/activity";
import { turnOff } from "@/lib/jukebox";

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
  const { data: room } = await supabaseAdmin
    .from("rooms")
    .select("fallback_playlist_id, jukebox_enabled, speaker_device_id, last_playing_at")
    .eq("id", roomId)
    .maybeSingle();

  // Switched off: do not touch the host's Spotify at all.
  if (!room?.jukebox_enabled) return { status: "off", detail: "The jukebox is switched off." };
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

    await spotifyFetch(token, `/me/player/shuffle?state=true&device_id=${deviceId}`, { method: "PUT" });
    const r = await spotifyFetch(token, `/me/player/play?device_id=${deviceId}`, {
      method: "PUT",
      body: JSON.stringify({ context_uri: `spotify:playlist:${room!.fallback_playlist_id}` }),
    });
    if (!r.ok) return { status: "error", detail: `Spotify play failed (${r.status})` };
    await supabaseAdmin.from("rooms").update({ last_playing_at: new Date().toISOString() }).eq("id", roomId);
    return { status: "ok", action: "started fill playlist" };
  }

  // 3. Something is playing. If people have songs waiting: line up exactly one in Spotify's queue,
  //    and if the fill playlist is what's playing, skip it so their song goes first.
  if (next || waiting) {
    let queuedNow: string | null = null;
    if (next && !waiting) {
      const r = await spotifyFetch(token, `/me/player/queue?uri=${encodeURIComponent(next.track_uri)}`, {
        method: "POST",
      });
      if (!r.ok) return { status: "error", detail: `Spotify queue failed (${r.status})` };
      await supabaseAdmin.from("queue_items").update({ enqueued: true }).eq("id", next.id);
      queuedNow = next.track_name;
    }

    const lastPlayed = items.filter((i) => i.played).sort((a, b) => b.position - a.position)[0];
    const playingFromQueue = !!lastPlayed && lastPlayed.track_uri === current.uri;
    if (!playingFromQueue && state.is_playing) {
      await spotifyFetch(token, "/me/player/next", { method: "POST" });
      return { status: "ok", action: "skipped a fill song so a queued song plays" };
    }
    if (queuedNow) return { status: "ok", action: `queued next: ${queuedNow}` };
  }

  return { status: "ok" };
}

// Skips whatever is playing right now.
export async function skipCurrent(roomId: string, by?: string): Promise<boolean> {
  const { data: room } = await supabaseAdmin.from("rooms").select("jukebox_enabled").eq("id", roomId).maybeSingle();
  if (!room?.jukebox_enabled) return false;
  const token = await getHostToken(roomId);
  if (!token) return false;

  // Note who picked the song being skipped, for the history.
  const stateRes = await spotifyFetch(token, "/me/player");
  const current = stateRes.status === 200 ? (await stateRes.json())?.item : null;

  const r = await spotifyFetch(token, "/me/player/next", { method: "POST" });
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
