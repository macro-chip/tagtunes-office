import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/app/api/auth/[...nextauth]/route";
import { getRequester } from "@/lib/identity";
import { getExplicitFlags } from "@/lib/spotify";

// GET /api/flags?uris=spotify:track:...,spotify:track:...  ->  { "<uri>": true | false }
// Spotify's explicit mark, so songs can be flagged before the office hears them. Unknown songs are left out.
export async function GET(req: NextRequest) {
  if (!getRequester(await getServerSession(authOptions))) {
    return NextResponse.json({ error: "Please sign in." }, { status: 401 });
  }
  const uris = (req.nextUrl.searchParams.get("uris") ?? "").split(",").filter(Boolean).slice(0, 100);
  return NextResponse.json(await getExplicitFlags(uris));
}
