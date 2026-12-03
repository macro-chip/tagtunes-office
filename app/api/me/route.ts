import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/app/api/auth/[...nextauth]/route";
import { getRequester } from "@/lib/identity";
import { supabaseAdmin } from "@/lib/supabase";
import { DEFAULT_MAX_PER_USER } from "@/lib/queue";

// GET /api/me?room=<code> — how many songs the signed-in person may have waiting
export async function GET(req: NextRequest) {
  const me = getRequester(await getServerSession(authOptions));
  if (!me) return NextResponse.json({ error: "Please sign in.", reason: "auth" }, { status: 401 });

  const room = req.nextUrl.searchParams.get("room")?.toUpperCase();
  if (!room) return NextResponse.json({ error: "Missing room" }, { status: 400 });

  const [{ data: own }, { data: r }] = await Promise.all([
    supabaseAdmin.from("user_limits").select("max_per_user").eq("user_id", me.id).maybeSingle(),
    supabaseAdmin.from("rooms").select("max_per_user").eq("id", room).maybeSingle(),
  ]);
  return NextResponse.json({ limit: own?.max_per_user ?? r?.max_per_user ?? DEFAULT_MAX_PER_USER });
}
