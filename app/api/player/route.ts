import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/app/api/auth/[...nextauth]/route";
import { supabaseAdmin } from "@/lib/supabase";
import { getHostToken, spotifyFetch } from "@/lib/hostSpotify";
import { getNowPlaying } from "@/lib/nowPlaying";
import { skipCurrent, tick } from "@/lib/playback";
import { getJukebox, pauseIfOnSpeaker, setSpeaker, turnOff, turnOn } from "@/lib/jukebox";

async function hostRoomId(): Promise<string | null> {
  const session = await getServerSession(authOptions);
  if (!session?.user?.spotifyId) return null;
  const { data } = await supabaseAdmin
    .from("rooms")
    .select("id")
    .eq("host_id", session.user.spotifyId)
    .order("created_at", { ascending: false });
  const forced = process.env.OFFICE_ROOM_CODE?.trim().toUpperCase();
  return data?.find((r) => r.id === forced)?.id ?? data?.[0]?.id ?? null;
}

// GET /api/player — now playing plus the devices the host can play on (host only)
export async function GET() {
  const roomId = await hostRoomId();
  if (!roomId) return NextResponse.json({ error: "Only the host can do this" }, { status: 401 });

  const nowPlaying = await getNowPlaying(roomId);
  let devices: Array<{ id: string; name: string; type: string; is_active: boolean }> = [];
  const token = await getHostToken(roomId);
  if (token) {
    const res = await spotifyFetch(token, "/me/player/devices");
    if (res.ok) devices = (await res.json()).devices ?? [];
  }
  return NextResponse.json({ ...nowPlaying, devices, jukebox: await getJukebox(roomId) });
}

// POST /api/player — { action: "play" | "pause" | "next" | "previous" | "volume" | "device" | "jukebox_on" | "jukebox_off", value? } (host only)
export async function POST(req: NextRequest) {
  const roomId = await hostRoomId();
  if (!roomId) return NextResponse.json({ error: "Only the host can do this" }, { status: 401 });

  const { action, value } = await req.json();

  // Turning the jukebox off must work even if the Spotify login has expired.
  if (action === "jukebox_off") {
    await pauseIfOnSpeaker(roomId).catch(() => {});
    await turnOff(roomId, "Switched off by the host.", "host");
    return NextResponse.json({ success: true });
  }

  const token = await getHostToken(roomId);
  if (!token) {
    return NextResponse.json({ error: "Spotify login expired. Log out and back in." }, { status: 401 });
  }

  if (action === "jukebox_on") {
    if (!(await getJukebox(roomId)).deviceId) {
      return NextResponse.json({ error: "Pick the speaker device first." }, { status: 400 });
    }
    const { overrideUntil } = await turnOn(roomId, "host");
    return NextResponse.json({ ...(await tick(roomId)), overrideUntil });
  }
  let res: Response | null = null;

  switch (action) {
    case "play": {
      res = await spotifyFetch(token, "/me/player/play", { method: "PUT" });
      // Nothing loaded yet? Let the jukebox brain start something.
      if (!res.ok) return NextResponse.json(await tick(roomId));
      break;
    }
    case "pause":
      res = await spotifyFetch(token, "/me/player/pause", { method: "PUT" });
      break;
    case "next":
      return NextResponse.json({ ok: await skipCurrent(roomId, "host") });
    case "previous":
      res = await spotifyFetch(token, "/me/player/previous", { method: "POST" });
      break;
    case "volume":
      res = await spotifyFetch(
        token,
        `/me/player/volume?volume_percent=${Math.max(0, Math.min(100, Math.round(Number(value))))}`,
        { method: "PUT" }
      );
      break;
    case "device":
      await setSpeaker(roomId, String(value));
      res = await spotifyFetch(token, "/me/player", {
        method: "PUT",
        body: JSON.stringify({ device_ids: [String(value)], play: false }),
      });
      break;
    default:
      return NextResponse.json({ error: "Unknown action" }, { status: 400 });
  }

  if (!res.ok) {
    return NextResponse.json({ error: `Spotify said no (${res.status}). Is the Spotify app open?` }, { status: 502 });
  }
  return NextResponse.json({ success: true });
}
