import { supabaseAdmin } from "@/lib/supabase";
import { getHostToken, spotifyFetch } from "@/lib/hostSpotify";
import { logActivity } from "@/lib/activity";
import { hoursFromRow, isOpen, OVERRIDE_HOURS } from "@/lib/hours";

export type JukeboxState = { enabled: boolean; deviceId: string | null; note: string | null };

export async function getJukebox(roomId: string): Promise<JukeboxState> {
  const { data } = await supabaseAdmin
    .from("rooms")
    .select("jukebox_enabled, speaker_device_id, jukebox_note")
    .eq("id", roomId)
    .maybeSingle();
  return { enabled: !!data?.jukebox_enabled, deviceId: data?.speaker_device_id ?? null, note: data?.jukebox_note ?? null };
}

// Once off, nothing here touches the host's Spotify until someone turns it on again.
export async function turnOff(roomId: string, note: string, by = "jukebox") {
  await supabaseAdmin.from("rooms").update({ jukebox_enabled: false, last_playing_at: null, jukebox_note: note }).eq("id", roomId);
  await logActivity({ roomId, event: "jukebox", actor: by, note });
}

// Switching on outside office hours is allowed, but only for a couple of hours, then it switches itself off again.
export async function turnOn(roomId: string, by: string): Promise<{ overrideUntil: string | null }> {
  const { data: row } = await supabaseAdmin
    .from("rooms")
    .select("hours_enabled, hours_start, hours_end, hours_days, hours_override_until")
    .eq("id", roomId)
    .maybeSingle();
  const outside = !isOpen(hoursFromRow(row));
  const overrideUntil = outside ? new Date(Date.now() + OVERRIDE_HOURS * 3600_000).toISOString() : null;
  await supabaseAdmin
    .from("rooms")
    .update({ jukebox_enabled: true, last_playing_at: null, jukebox_note: null, hours_override_until: overrideUntil })
    .eq("id", roomId);
  await logActivity({
    roomId,
    event: "jukebox",
    actor: by,
    note: outside ? `switched on outside office hours (runs for ${OVERRIDE_HOURS} h)` : "switched on",
  });
  return { overrideUntil };
}

export async function setSpeaker(roomId: string, deviceId: string) {
  await supabaseAdmin.from("rooms").update({ speaker_device_id: deviceId }).eq("id", roomId);
}

// Stops the music only when it is playing on the jukebox speaker, never on a personal device.
export async function pauseIfOnSpeaker(roomId: string): Promise<void> {
  const [token, jb] = await Promise.all([getHostToken(roomId), getJukebox(roomId)]);
  if (!token || !jb.deviceId) return;
  const res = await spotifyFetch(token, "/me/player");
  const state = res.status === 200 ? await res.json() : null;
  if (state?.is_playing && state.device?.id === jb.deviceId) {
    await spotifyFetch(token, `/me/player/pause?device_id=${jb.deviceId}`, { method: "PUT" });
  }
}
