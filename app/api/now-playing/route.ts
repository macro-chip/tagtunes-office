import { NextRequest, NextResponse } from "next/server";
import { getNowPlaying } from "@/lib/nowPlaying";

// GET /api/now-playing?room=<code> — what's playing right now (public, read-only)
export async function GET(req: NextRequest) {
  const room = req.nextUrl.searchParams.get("room")?.toUpperCase();
  if (!room) return NextResponse.json({ error: "Missing room" }, { status: 400 });
  return NextResponse.json(await getNowPlaying(room));
}
