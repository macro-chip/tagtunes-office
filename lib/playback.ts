import { supabaseAdmin } from "@/lib/supabase";
import { getHostToken, spotifyFetch } from "@/lib/hostSpotify";
import { orderUpcoming } from "@/lib/order";
import type { QueueItem } from "@/types/queue";

type Item = QueueItem & { enqueued?: boolean | null };

export type TickResult = {
  status: "ok" | "no-token" | "no-device" | "idle" | "error";
  action?: string;
  detail?: string;
};

// Moves a song that has started playing to the end of the position range, so played songs stay in play order.
async function markPlayed(roomId: string, id: string): Promise<number> {
  const { data: top } = await supabaseAdmin
    .from("queue_items")
    .select("position")
    .eq("room_id", roomId)
    .order("position", { ascending: false })
    .limit(1)
    .maybeSingle();
  const position = (top?.position ?? 0) + 1000;
  await supabaseAdmin.from("queue_items").update({ played: true, enqueued: false, position }).eq("id", id);
  return position;
}

async function pickDevice(token: string): Promise<string | null> {
  const res = await spotifyFetch(token, "/me/player/devices");
  if (!res.ok) return null;
  const { devices } = await res.json();
  if (!devices?.length) return null;
  return (devices.find((d: { is_active: boolean }) => d.is_active) ?? devices[0]).id;
}

// One pass of the jukebox brain. Safe to call as often as you like.
//  - the song now playing is marked as played
//  - the next song (fair order) is added to Spotify's own queue ahead of time, so songs change without a gap
//  - if nothing is playing, start the next song, or the shuffled fill playlist
export async function tick(roomId: string): Promise<TickResult> {
  const token = await getHostToken(roomId);
  if (!token) return { status: "no-token", detail: "The host needs to log in again." };

  const { data: room } = await supabaseAdmin
    .from("rooms")
    .select("fallback_playlist_id")
    .eq("id", roomId)
    .maybeSingle();
  const { data: rows } = await supabaseAdmin.from("queue_items").select("*").eq("room_id", roomId);
  const items = (rows ?? []) as Item[];

  const stateRes = await spotifyFetch(token, "/me/player");
  const state = stateRes.status === 200 ? await stateRes.json() : null;
  const current = state?.item ?? null;

  // 1. Whatever is playing now has started, so it's "played".
  if (current) {
    const hit = items.find((i) => !i.played && i.track_uri === current.uri);
    if (hit) {
      hit.position = await markPlayed(roomId, hit.id);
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

    const deviceId: string | null = state?.device?.id ?? (await pickDevice(token));
    if (!deviceId) {
      return { status: "no-device", detail: "Open the Spotify app on the speaker device." };
    }

    if (target) {
      const r = await spotifyFetch(token, `/me/player/play?device_id=${deviceId}`, {
        method: "PUT",
        body: JSON.stringify({ uris: [target.track_uri] }),
      });
      if (!r.ok) return { status: "error", detail: `Spotify play failed (${r.status})` };
      await markPlayed(roomId, target.id);
      return { status: "ok", action: `started ${target.track_name}` };
    }

    await spotifyFetch(token, `/me/player/shuffle?state=true&device_id=${deviceId}`, { method: "PUT" });
    const r = await spotifyFetch(token, `/me/player/play?device_id=${deviceId}`, {
      method: "PUT",
      body: JSON.stringify({ context_uri: `spotify:playlist:${room!.fallback_playlist_id}` }),
    });
    if (!r.ok) return { status: "error", detail: `Spotify play failed (${r.status})` };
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
export async function skipCurrent(roomId: string): Promise<boolean> {
  const token = await getHostToken(roomId);
  if (!token) return false;
  const r = await spotifyFetch(token, "/me/player/next", { method: "POST" });
  return r.ok;
}
