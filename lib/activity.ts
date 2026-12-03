import { supabaseAdmin } from "@/lib/supabase";

export type ActivityEvent = "queued" | "played" | "skipped" | "removed" | "timeout" | "untimeout" | "ban" | "unban" | "limit" | "admin" | "jukebox";

export type ActivityInput = {
  roomId?: string | null;
  event: ActivityEvent;
  userId?: string | null;
  userName?: string | null;
  trackUri?: string | null;
  trackName?: string | null;
  artist?: string | null;
  actor?: string | null;
  note?: string | null;
  at?: string;
};

// Best effort: history must never break queueing or playback.
export async function logActivity(...entries: ActivityInput[]): Promise<void> {
  if (entries.length === 0) return;
  try {
    await supabaseAdmin.from("activity_log").insert(
      entries.map((e) => ({
        room_id: e.roomId ?? null,
        event: e.event,
        user_id: e.userId ?? null,
        user_name: e.userName ?? null,
        track_uri: e.trackUri ?? null,
        track_name: e.trackName ?? null,
        artist: e.artist ?? null,
        actor: e.actor ?? null,
        note: e.note ?? null,
        ...(e.at && { at: e.at }),
      }))
    );
  } catch (err) {
    console.error("activity log failed", err);
  }
}

type Row = {
  room_id?: string | null;
  added_by?: string | null;
  added_by_id?: string | null;
  track_uri: string;
  track_name: string;
  artist: string;
};

// Turns queue rows into log entries for a given event.
export function fromQueueRows(rows: Row[], event: ActivityEvent, extra: Partial<ActivityInput> = {}): ActivityInput[] {
  return rows.map((r) => ({
    roomId: r.room_id,
    event,
    userId: r.added_by_id,
    userName: r.added_by,
    trackUri: r.track_uri,
    trackName: r.track_name,
    artist: r.artist,
    ...extra,
  }));
}
