import { supabaseAdmin } from "@/lib/supabase";
import type { QueueItem } from "@/types/queue";
import { fromQueueRows, logActivity } from "@/lib/activity";

const TRACK_URI = /^spotify:track:[A-Za-z0-9]+$/;
export const DEFAULT_MAX_PER_USER = 10;

export type AddTrackInput = {
  roomId: string;
  trackUri: string;
  trackName: string;
  artist: string;
  albumImage?: string | null;
  addedBy: string;
  // Stable identity used for the per-person limit: "slack:<user id>" or a per-device id.
  addedById: string;
  // Spotify id of the person making the request, if they're logged in (host is exempt from limits).
  requesterSpotifyId?: string | null;
};

export type AddTrackResult =
  | { ok: true; item: QueueItem }
  | { ok: false; status: number; reason: "limit" | "duplicate" | "invalid" | "no-room" | "timeout" | "error"; message: string };

export async function addTrackToQueue(input: AddTrackInput): Promise<AddTrackResult> {
  if (!TRACK_URI.test(input.trackUri)) {
    return { ok: false, status: 400, reason: "invalid", message: "That doesn't look like a Spotify track." };
  }

  const { data: room } = await supabaseAdmin
    .from("rooms")
    .select("id, host_id, max_per_user, jukebox_enabled")
    .eq("id", input.roomId)
    .maybeSingle();

  if (!room) return { ok: false, status: 404, reason: "no-room", message: "Room not found." };

  const isHost = !!input.requesterSpotifyId && input.requesterSpotifyId === room.host_id;

  if (!isHost && !room.jukebox_enabled) {
    return {
      ok: false,
      status: 503,
      reason: "error",
      message: "The jukebox is switched off right now, so songs can't be added. Ask the host to turn it on.",
    };
  }

  if (!isHost) {
    const { data: block } = await supabaseAdmin
      .from("blocked_users")
      .select("until, permanent")
      .eq("user_id", input.addedById)
      .gt("until", new Date().toISOString())
      .maybeSingle();
    if (block) {
      return {
        ok: false,
        status: 403,
        reason: "timeout",
        message: block.permanent
          ? "You've been blocked from queueing songs. Please talk to the office music admin."
          : `You're on a timeout until ${formatTime(block.until)}, so no queueing for now.`,
      };
    }

    const { data: own } = await supabaseAdmin
      .from("user_limits")
      .select("max_per_user")
      .eq("user_id", input.addedById)
      .maybeSingle();
    const max = own?.max_per_user ?? room.max_per_user ?? DEFAULT_MAX_PER_USER;
    const { count } = await supabaseAdmin
      .from("queue_items")
      .select("id", { count: "exact", head: true })
      .eq("room_id", room.id)
      .eq("added_by_id", input.addedById)
      .eq("played", false);

    if ((count ?? 0) >= max) {
      return {
        ok: false,
        status: 429,
        reason: "limit",
        message: `You already have ${max} song${max === 1 ? "" : "s"} waiting in the queue. Wait for one to play, then add another.`,
      };
    }
  }

  const { data: dupe } = await supabaseAdmin
    .from("queue_items")
    .select("id")
    .eq("room_id", room.id)
    .eq("track_uri", input.trackUri)
    .eq("played", false)
    .limit(1);

  if (dupe && dupe.length > 0) {
    return { ok: false, status: 409, reason: "duplicate", message: "That song is already in the queue." };
  }

  const { data: maxRow } = await supabaseAdmin
    .from("queue_items")
    .select("position")
    .eq("room_id", room.id)
    .order("position", { ascending: false })
    .limit(1)
    .maybeSingle();

  const position = (maxRow?.position ?? 0) + 1000;

  const { data, error } = await supabaseAdmin
    .from("queue_items")
    .insert({
      room_id: room.id,
      track_uri: input.trackUri,
      track_name: input.trackName,
      artist: input.artist,
      added_by: input.addedBy || "Guest",
      added_by_id: input.addedById,
      position,
      album_image: input.albumImage ?? null,
    })
    .select()
    .single();

  if (error || !data) {
    return { ok: false, status: 500, reason: "error", message: error?.message ?? "Could not add the song." };
  }

  await logActivity(...fromQueueRows([data], "queued"));
  return { ok: true, item: data as QueueItem };
}

// The Slack command targets one room: OFFICE_ROOM_CODE if set, otherwise the newest room.
export async function getOfficeRoom(): Promise<{ id: string } | null> {
  const forced = process.env.OFFICE_ROOM_CODE?.trim().toUpperCase();
  if (forced) {
    const { data } = await supabaseAdmin.from("rooms").select("id").eq("id", forced).maybeSingle();
    return data;
  }
  const { data } = await supabaseAdmin
    .from("rooms")
    .select("id")
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  return data;
}

export function formatTime(iso: string): string {
  return new Date(iso).toLocaleTimeString("en-NZ", {
    timeZone: "Pacific/Auckland",
    hour: "numeric",
    minute: "2-digit",
  });
}

// Blocks someone from queueing and removes their songs that are still waiting.
export async function timeoutUser(userId: string, minutes: number, by: string, roomId?: string) {
  const until = new Date(Date.now() + minutes * 60_000).toISOString();
  await supabaseAdmin.from("blocked_users").upsert({ user_id: userId, until, blocked_by: by });

  let removed = 0;
  let alreadyInSpotifyQueue = false;
  if (roomId) {
    const { data } = await supabaseAdmin
      .from("queue_items")
      .delete()
      .eq("room_id", roomId)
      .eq("added_by_id", userId)
      .eq("played", false)
      .select("*");
    removed = data?.length ?? 0;
    await logActivity(...fromQueueRows(data ?? [], "removed", { actor: by, note: "timeout" }));
    // One song may already be lined up inside Spotify's own queue; only a skip stops that one.
    alreadyInSpotifyQueue = !!data?.some((d) => d.enqueued);
  }
  await logActivity({ roomId, event: "timeout", userId, actor: by, note: `${minutes} min, until ${until}` });
  return { until, removed, alreadyInSpotifyQueue };
}

// A ban is a block with no end date.
export async function banUser(userId: string, by: string, roomId?: string) {
  await supabaseAdmin
    .from("blocked_users")
    .upsert({ user_id: userId, until: "2999-12-31T00:00:00Z", permanent: true, blocked_by: by });

  let removed = 0;
  if (roomId) {
    const { data } = await supabaseAdmin
      .from("queue_items")
      .delete()
      .eq("room_id", roomId)
      .eq("added_by_id", userId)
      .eq("played", false)
      .select("*");
    removed = data?.length ?? 0;
    await logActivity(...fromQueueRows(data ?? [], "removed", { actor: by, note: "ban" }));
  }
  await logActivity({ roomId, event: "ban", userId, actor: by });
  return { removed };
}

// Lifts a timeout or a ban.
export async function liftTimeout(userId: string, by?: string): Promise<boolean> {
  const { data } = await supabaseAdmin.from("blocked_users").delete().eq("user_id", userId).select("user_id, permanent");
  const lifted = (data?.length ?? 0) > 0;
  if (lifted) await logActivity({ event: data![0].permanent ? "unban" : "untimeout", userId, actor: by });
  return lifted;
}

// A personal limit that replaces the room-wide one; null puts them back on the room limit.
export async function setUserLimit(userId: string, limit: number | null, by: string) {
  if (limit === null) {
    await supabaseAdmin.from("user_limits").delete().eq("user_id", userId);
  } else {
    await supabaseAdmin.from("user_limits").upsert({ user_id: userId, max_per_user: limit, set_by: by });
  }
  await logActivity({ event: "limit", userId, actor: by, note: limit === null ? "back to the room limit" : `${limit} songs` });
}

export type RemoveOwnResult = { ok: true; track: string } | { ok: false; status: number; message: string };

// Lets someone take back a song of their own that hasn't started yet.
// `itemId` picks one; without it their most recently added waiting song goes.
export async function removeOwnSong(roomId: string, userId: string, itemId?: string): Promise<RemoveOwnResult> {
  let q = supabaseAdmin
    .from("queue_items")
    .select("*")
    .eq("room_id", roomId)
    .eq("added_by_id", userId)
    .eq("played", false);
  if (itemId) q = q.eq("id", itemId);
  const { data } = await q.order("created_at", { ascending: false }).limit(1);
  const item = data?.[0];
  if (!item) return { ok: false, status: 404, message: itemId ? "That song isn't yours, or it has already played." : "You don't have a song waiting." };
  if (item.enqueued) {
    return { ok: false, status: 409, message: `"${item.track_name}" is already lined up to play next, so it can't be taken back now.` };
  }
  const { error } = await supabaseAdmin.from("queue_items").delete().eq("id", item.id).eq("played", false);
  if (error) return { ok: false, status: 500, message: "Couldn't remove the song. Try again." };
  await logActivity(...fromQueueRows([item], "removed", { actor: userId, note: "taken back by the person who picked it" }));
  return { ok: true, track: item.track_name };
}
