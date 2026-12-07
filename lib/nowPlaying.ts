import { supabaseAdmin } from "@/lib/supabase";
import { getHostToken, spotifyFetch } from "@/lib/hostSpotify";
import { getJukebox } from "@/lib/jukebox";

export type NowPlaying = {
  status: "ok" | "no-token" | "no-device" | "off";
  isPlaying?: boolean;
  progressMs?: number;
  durationMs?: number;
  device?: string | null;
  volume?: number | null;
  track: { name: string; artists: string; image: string | null; uri: string } | null;
  // "queue" = someone picked it, "fill" = from the host's fill playlist
  source?: "queue" | "fill";
  addedBy?: string | null;
  itemId?: string | null;
  note?: string | null;
};

// Cached briefly so many guests polling doesn't hammer Spotify.
const cache = new Map<string, { at: number; value: NowPlaying }>();

// Forget the cached answer, e.g. right after a skip, so the next read shows the new song.
export function clearNowPlayingCache(roomId: string) {
  cache.delete(roomId);
}

export async function getNowPlaying(roomId: string): Promise<NowPlaying> {
  // Off means no Spotify calls at all.
  const jb = await getJukebox(roomId);
  if (!jb.enabled) return { status: "off", track: null, note: jb.note };

  const hit = cache.get(roomId);
  if (hit && Date.now() - hit.at < 4000) return hit.value;

  const token = await getHostToken(roomId);
  if (!token) return { status: "no-token", track: null };

  const res = await spotifyFetch(token, "/me/player");
  if (res.status !== 200) return { status: "no-device", track: null };

  const s = await res.json();
  const t = s.item;
  let value: NowPlaying;

  if (!t) {
    value = { status: "ok", isPlaying: false, device: s.device?.name ?? null, track: null };
  } else {
    const { data: last } = await supabaseAdmin
      .from("queue_items")
      .select("id, track_uri, added_by")
      .eq("room_id", roomId)
      .eq("played", true)
      .order("position", { ascending: false })
      .limit(1)
      .maybeSingle();
    const fromQueue = last?.track_uri === t.uri;

    value = {
      status: "ok",
      isPlaying: !!s.is_playing,
      progressMs: s.progress_ms ?? 0,
      durationMs: t.duration_ms ?? 0,
      device: s.device?.name ?? null,
      volume: s.device?.volume_percent ?? null,
      track: {
        name: t.name,
        artists: (t.artists ?? []).map((a: { name: string }) => a.name).join(", "),
        image: t.album?.images?.[0]?.url ?? null,
        uri: t.uri,
      },
      source: fromQueue ? "queue" : "fill",
      addedBy: fromQueue ? last?.added_by ?? null : null,
      itemId: fromQueue ? last?.id ?? null : null,
    };
  }

  cache.set(roomId, { at: Date.now(), value });
  return value;
}
