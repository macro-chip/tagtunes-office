import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/app/api/auth/[...nextauth]/route";
import { isOfficeHost } from "@/lib/hostAuth";
import { supabaseAdmin } from "@/lib/supabase";
import { envAdminIds, getAdminIds } from "@/lib/admins";
import { logActivity } from "@/lib/activity";
import { banUser, getOfficeRoom, liftTimeout, setUserLimit, timeoutUser } from "@/lib/queue";

async function guard() {
  const session = await getServerSession(authOptions);
  return (await isOfficeHost(session)) ? null : NextResponse.json({ error: "Only the host can do that." }, { status: 403 });
}

// GET /api/people — everyone who has used the jukebox, with their block and limit (host only)
export async function GET() {
  const denied = await guard();
  if (denied) return denied;

  const names = new Map<string, string>();
  const { data: log } = await supabaseAdmin
    .from("activity_log")
    .select("user_id, user_name")
    .not("user_id", "is", null)
    .not("user_name", "is", null)
    .order("at", { ascending: true })
    .limit(5000);
  for (const r of log ?? []) names.set(r.user_id, r.user_name);
  const { data: waiting } = await supabaseAdmin
    .from("queue_items")
    .select("added_by_id, added_by")
    .eq("played", false)
    .not("added_by_id", "is", null);
  const waitingCount = new Map<string, number>();
  for (const r of waiting ?? []) {
    if (!names.has(r.added_by_id)) names.set(r.added_by_id, r.added_by);
    waitingCount.set(r.added_by_id, (waitingCount.get(r.added_by_id) ?? 0) + 1);
  }

  const { data: blocks } = await supabaseAdmin.from("blocked_users").select("user_id, until, permanent");
  const { data: limits } = await supabaseAdmin.from("user_limits").select("user_id, max_per_user");
  const now = Date.now();
  const block = new Map(
    (blocks ?? []).filter((b) => b.permanent || new Date(b.until).getTime() > now).map((b) => [b.user_id, b])
  );
  const limit = new Map((limits ?? []).map((l) => [l.user_id, l.max_per_user]));

  const { data: adminRows } = await supabaseAdmin.from("admins").select("user_id, name");
  const dbAdmins = new Set((adminRows ?? []).map((a) => a.user_id));
  for (const a of adminRows ?? []) if (a.name && !names.has(a.user_id)) names.set(a.user_id, a.name);
  const permanent = new Set(envAdminIds().map((id) => `slack:${id}`));

  const ids = new Set([...names.keys(), ...block.keys(), ...limit.keys(), ...dbAdmins, ...permanent]);
  const people = [...ids]
    .map((id) => ({
      user_id: id,
      name: names.get(id) ?? id.replace(/^slack:/, ""),
      blocked: block.has(id) ? { until: block.get(id)!.until, permanent: !!block.get(id)!.permanent } : null,
      limit: limit.get(id) ?? null,
      waiting: waitingCount.get(id) ?? 0,
      admin: dbAdmins.has(id) || permanent.has(id),
      permanentAdmin: permanent.has(id),
    }))
    .filter((p) => !p.user_id.startsWith("spotify:"))
    .sort((a, b) => a.name.localeCompare(b.name));

  const roomCode = process.env.OFFICE_ROOM_CODE?.trim().toUpperCase();
  const { data: room } = roomCode ? await supabaseAdmin.from("rooms").select("max_per_user").eq("id", roomCode).maybeSingle() : { data: null };
  return NextResponse.json({ people, roomLimit: room?.max_per_user ?? 10 });
}

// POST /api/people — { user_id, action: "timeout" | "ban" | "unblock" | "limit" | "make_admin" | "remove_admin", ... } (host only)
export async function POST(req: NextRequest) {
  const denied = await guard();
  if (denied) return denied;

  const { user_id, action, minutes, limit, name } = await req.json();
  if (typeof user_id !== "string" || !/^slack:[A-Z0-9]{2,20}$/.test(user_id)) {
    return NextResponse.json({ error: "Unknown person." }, { status: 400 });
  }
  if ((await getAdminIds()).has(user_id.slice(6)) && (action === "timeout" || action === "ban")) {
    return NextResponse.json({ error: "You can't block an admin." }, { status: 400 });
  }
  const room = await getOfficeRoom();

  switch (action) {
    case "timeout": {
      const m = Math.min(Math.max(Math.round(Number(minutes)) || 60, 1), 1440);
      await timeoutUser(user_id, m, "host", room?.id);
      break;
    }
    case "ban":
      await banUser(user_id, "host", room?.id);
      break;
    case "unblock":
      await liftTimeout(user_id, "host");
      break;
    case "limit": {
      const n = limit === null ? null : Math.round(Number(limit));
      if (n !== null && !(n >= 1 && n <= 50)) {
        return NextResponse.json({ error: "The limit must be from 1 to 50." }, { status: 400 });
      }
      await setUserLimit(user_id, n, "host");
      break;
    }
    case "make_admin": {
      await supabaseAdmin.from("admins").upsert({ user_id, name: typeof name === "string" ? name.slice(0, 80) : null, added_by: "host" });
      await logActivity({ event: "admin", userId: user_id, actor: "host", note: "made admin" });
      break;
    }
    case "remove_admin": {
      if (envAdminIds().includes(user_id.slice(6))) {
        return NextResponse.json({ error: "This admin is set in Vercel (SLACK_ADMIN_IDS) and can't be removed here." }, { status: 400 });
      }
      await supabaseAdmin.from("admins").delete().eq("user_id", user_id);
      await logActivity({ event: "admin", userId: user_id, actor: "host", note: "admin removed" });
      break;
    }
    default:
      return NextResponse.json({ error: "Unknown action." }, { status: 400 });
  }
  return NextResponse.json({ ok: true });
}
