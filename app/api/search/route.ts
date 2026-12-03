import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/app/api/auth/[...nextauth]/route";
import { getRequester } from "@/lib/identity";
import { searchTracks } from "@/lib/spotify";

// GET /api/search?q=<text> — uses an app-level Spotify token so it keeps working
// all day (the host's own token expires after an hour).
export async function GET(req: NextRequest) {
  if (!getRequester(await getServerSession(authOptions))) {
    return NextResponse.json({ error: "Please sign in to search.", reason: "auth" }, { status: 401 });
  }

  const q = req.nextUrl.searchParams.get("q");

  if (!q) {
    return NextResponse.json({ error: "Missing q" }, { status: 400 });
  }

  try {
    return NextResponse.json(await searchTracks(q, 10));
  } catch {
    return NextResponse.json({ error: "Spotify search failed" }, { status: 502 });
  }
}
