import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { getToken } from "next-auth/jwt";
import { authOptions } from "@/app/api/auth/[...nextauth]/route";
import { createClient } from "@supabase/supabase-js";
import { parsePlaylistId } from "@/lib/spotify";
import { DEFAULT_MAX_PER_USER } from "@/lib/queue";
import { parseClock } from "@/lib/hours";

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!
);

function generateRoomCode(): string {
  return Math.random().toString(36).substring(2, 8).toUpperCase();
}

// GET /api/rooms?code=ABC123 — validate a room code (guests)
export async function GET(req: NextRequest) {
  const code = req.nextUrl.searchParams.get("code");

  if (!code) {
    return NextResponse.json({ error: "Missing room code" }, { status: 400 });
  }

  const { data, error } = await supabase
    .from("rooms")
    .select("id, name, host_id, created_at, max_per_user, fallback_playlist_id, hours_enabled, hours_start, hours_end, hours_days")
    .eq("id", code.toUpperCase())
    .single();

  if (error || !data) {
    return NextResponse.json({ error: "Room not found" }, { status: 404 });
  }

  return NextResponse.json(data);
}

// PATCH /api/rooms — host updates their room settings
// Body: { fallback_playlist_id?: string | null (URL, URI or ID; null/"" clears), max_per_user?: number }
export async function PATCH(req: NextRequest) {
  const session = await getServerSession(authOptions);

  if (!session?.user?.spotifyId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = await req.json();
  const update: {
    fallback_playlist_id?: string | null;
    max_per_user?: number;
    hours_enabled?: boolean;
    hours_start?: string;
    hours_end?: string;
    hours_days?: number[];
  } = {};

  if (body.fallback_playlist_id !== undefined) {
    if (body.fallback_playlist_id === null || String(body.fallback_playlist_id).trim() === "") {
      update.fallback_playlist_id = null;
    } else {
      const id = parsePlaylistId(String(body.fallback_playlist_id));
      if (!id) {
        return NextResponse.json({ error: "That doesn't look like a Spotify playlist link." }, { status: 400 });
      }
      update.fallback_playlist_id = id;
    }
  }

  if (body.max_per_user !== undefined) {
    const n = Number(body.max_per_user);
    if (!Number.isInteger(n) || n < 1 || n > 20) {
      return NextResponse.json({ error: "Songs per person must be a whole number from 1 to 20." }, { status: 400 });
    }
    update.max_per_user = n;
  }

  if (body.hours_enabled !== undefined) update.hours_enabled = !!body.hours_enabled;
  if (body.hours_start !== undefined || body.hours_end !== undefined) {
    const start = parseClock(String(body.hours_start ?? ""));
    const end = parseClock(String(body.hours_end ?? ""));
    if (start === null || end === null || start >= end) {
      return NextResponse.json({ error: "Use times like 08:30 and 17:30, with the finish after the start." }, { status: 400 });
    }
    update.hours_start = String(body.hours_start).trim().padStart(5, "0");
    update.hours_end = String(body.hours_end).trim().padStart(5, "0");
  }
  if (body.hours_days !== undefined) {
    const days: number[] = Array.isArray(body.hours_days) ? [...new Set<number>(body.hours_days.map(Number))] : [];
    if (days.length === 0 || days.some((d) => !Number.isInteger(d) || d < 0 || d > 6)) {
      return NextResponse.json({ error: "Pick at least one day." }, { status: 400 });
    }
    update.hours_days = days.sort();
  }

  if (Object.keys(update).length === 0) {
    return NextResponse.json({ error: "Nothing to update" }, { status: 400 });
  }

  const { data, error } = await supabase
    .from("rooms")
    .update(update)
    .eq("host_id", session.user.spotifyId)
    .select("id, max_per_user, fallback_playlist_id, hours_enabled, hours_start, hours_end, hours_days");

  if (error || !data || data.length === 0) {
    return NextResponse.json({ error: error?.message ?? "Room not found" }, { status: error ? 500 : 404 });
  }

  return NextResponse.json(data[0]);
}

// POST /api/rooms — host creates a room
export async function POST(req: NextRequest) {
  const session = await getServerSession(authOptions);

  if (!session?.user?.spotifyId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  // Keep the host's Spotify login on the server so playback can be driven without a browser tab.
  const jwt = await getToken({ req });
  const tokens = {
    access_token: session.accessToken,
    ...(jwt?.refreshToken ? { refresh_token: jwt.refreshToken as string } : {}),
    ...(jwt?.accessTokenExpires ? { token_expires_at: jwt.accessTokenExpires as number } : {}),
  };

  // A fixed, permanent room (e.g. OFFICE_ROOM_CODE=AUCKLAND -> /AUCKLAND). Only its host can log in as host.
  const officeCode = process.env.OFFICE_ROOM_CODE?.trim().toUpperCase();
  if (officeCode) {
    const { data: office } = await supabase
      .from("rooms")
      .select("id, host_id")
      .eq("id", officeCode)
      .maybeSingle();

    if (office) {
      if (office.host_id !== session.user.spotifyId) {
        return NextResponse.json({ error: "This room is hosted by someone else." }, { status: 403 });
      }
      await supabase.from("rooms").update(tokens).eq("id", officeCode);
      return NextResponse.json({ id: officeCode });
    }

    const { error: createError } = await supabase.from("rooms").insert({
      id: officeCode,
      host_id: session.user.spotifyId,
      name: "Office Jukebox",
      max_per_user: DEFAULT_MAX_PER_USER,
      ...tokens,
    });
    if (createError) {
      return NextResponse.json({ error: createError.message }, { status: 500 });
    }
    return NextResponse.json({ id: officeCode }, { status: 201 });
  }

  // Check for existing room first
  const { data: existing } = await supabase
    .from("rooms")
    .select("id")
    .eq("host_id", session.user.spotifyId)
    .order("created_at", { ascending: false })
    .limit(1)
    .single();

  if (existing) {
    await supabase
      .from("rooms")
      .update(tokens)
      .eq("id", existing.id);
    return NextResponse.json({ id: existing.id });
  }

  // No existing room
  const { name } = await req.json();
  const code = generateRoomCode(); // TODO handle collision of room code

  const { data, error } = await supabase
    .from("rooms")
    .insert({
      id: code,
      host_id: session.user.spotifyId,
      name: name ?? "My Room",
      max_per_user: DEFAULT_MAX_PER_USER,
      ...tokens,
    })
    .select()
    .single();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json(data, { status: 201 });
}
