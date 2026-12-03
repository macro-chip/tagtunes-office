import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/app/api/auth/[...nextauth]/route";
import { supabaseAdmin } from "@/lib/supabase";
import { isOfficeHost } from "@/lib/hostAuth";

type Log = {
  id: string;
  at: string;
  event: string;
  user_id: string | null;
  user_name: string | null;
  track_name: string | null;
  artist: string | null;
  actor: string | null;
  note: string | null;
};

const NZ = (iso: string) =>
  new Date(iso).toLocaleString("en-NZ", { timeZone: "Pacific/Auckland", hour12: false });

function csvCell(v: string | null | undefined) {
  let s = v ?? "";
  // Stop spreadsheet apps treating a song title as a formula.
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return `"${s.replace(/"/g, '""')}"`;
}

// GET /api/report?from=YYYY-MM-DD&to=YYYY-MM-DD&user=<slack:ID>&format=csv  (host only)
export async function GET(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.spotifyId) {
    return NextResponse.json({ error: "Only the host can view reports." }, { status: 401 });
  }
  if (!(await isOfficeHost(session))) {
    return NextResponse.json({ error: "Only the host can view reports." }, { status: 403 });
  }

  const p = req.nextUrl.searchParams;
  const date = /^\d{4}-\d{2}-\d{2}$/;
  // Dates are office-local (NZ); +13:00 covers daylight time closely enough for day bounds.
  const from = date.test(p.get("from") ?? "") ? new Date(`${p.get("from")}T00:00:00+13:00`) : new Date(Date.now() - 7 * 864e5);
  const to = date.test(p.get("to") ?? "") ? new Date(`${p.get("to")}T23:59:59+13:00`) : new Date();
  const user = p.get("user");

  let q = supabaseAdmin
    .from("activity_log")
    .select("id, at, event, user_id, user_name, track_name, artist, actor, note")
    .gte("at", from.toISOString())
    .lte("at", to.toISOString())
    .order("at", { ascending: false })
    .limit(5000);
  if (user) q = q.eq("user_id", user);

  const { data, error } = await q;
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  const rows = (data ?? []) as Log[];

  // Admin actions only carry ids; show the name we know for that person.
  const names = new Map<string, string>();
  for (const r of [...rows].reverse()) if (r.user_id && r.user_name) names.set(r.user_id, r.user_name);
  const who = (id: string | null) => (id ? (names.get(id) ?? id.replace(/^slack:/, "")) : "");

  const events = rows.map((r) => ({
    ...r,
    person: who(r.user_id),
    actor_name: r.actor?.startsWith("slack:") ? who(r.actor) : (r.actor ?? ""),
    when: NZ(r.at),
  }));

  if (p.get("format") === "csv") {
    const header = ["When (NZ)", "Event", "Person", "Slack ID", "Song", "Artist", "Done by", "Note"];
    const lines = events.map((e) =>
      [e.when, e.event, e.person, e.user_id?.replace(/^slack:/, "") ?? "", e.track_name, e.artist, e.actor_name, e.note]
        .map(csvCell)
        .join(",")
    );
    return new NextResponse([header.map(csvCell).join(","), ...lines].join("\r\n"), {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="jukebox-report-${new Date().toISOString().slice(0, 10)}.csv"`,
      },
    });
  }

  // Votes on songs in the same period (voters stay anonymous in the report).
  let vq = supabaseAdmin
    .from("song_votes")
    .select("at, queue_item_id, track_uri, track_name, artist, picked_by_id, picked_by, vote")
    .gte("at", from.toISOString())
    .lte("at", to.toISOString())
    .limit(10000);
  if (user) vq = vq.eq("picked_by_id", user);
  const { data: voteRows } = await vq;
  const songs = new Map<string, { when: string; song: string; artist: string; picked_by: string; picked_by_id: string | null; up: number; down: number }>();
  for (const v of voteRows ?? []) {
    const key = v.queue_item_id ?? v.track_uri;
    const s = songs.get(key) ?? { when: NZ(v.at), song: v.track_name ?? "", artist: v.artist ?? "", picked_by: v.picked_by ?? "Fill playlist", picked_by_id: v.picked_by_id, up: 0, down: 0 };
    if (v.vote === 1) s.up++;
    else s.down++;
    songs.set(key, s);
  }
  const songVotes = [...songs.values()].sort((a, b) => b.down - a.down || b.up - a.up);

  if (p.get("format") === "csv-votes") {
    const header = ["Last vote (NZ)", "Song", "Artist", "Picked by", "Thumbs up", "Thumbs down"];
    const lines = songVotes.map((s) => [s.when, s.song, s.artist, s.picked_by, String(s.up), String(s.down)].map(csvCell).join(","));
    return new NextResponse([header.map(csvCell).join(","), ...lines].join("\r\n"), {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="jukebox-votes-${new Date().toISOString().slice(0, 10)}.csv"`,
      },
    });
  }

  // Per-person totals.
  const byPerson = new Map<string, { user_id: string; name: string; queued: number; played: number; removed: number; skipped: number; timeouts: number; up: number; down: number; last: string }>();
  for (const e of events) {
    if (!e.user_id) continue;
    const s = byPerson.get(e.user_id) ?? { user_id: e.user_id, name: e.person, queued: 0, played: 0, removed: 0, skipped: 0, timeouts: 0, up: 0, down: 0, last: e.when };
    if (e.event === "queued") s.queued++;
    else if (e.event === "played") s.played++;
    else if (e.event === "removed") s.removed++;
    else if (e.event === "skipped") s.skipped++;
    else if (e.event === "timeout" || e.event === "ban") s.timeouts++;
    byPerson.set(e.user_id, s);
  }

  for (const s of songVotes) {
    if (!s.picked_by_id) continue;
    const row = byPerson.get(s.picked_by_id);
    if (row) {
      row.up += s.up;
      row.down += s.down;
    }
  }

  return NextResponse.json({
    songVotes,
    events,
    people: [...byPerson.values()].sort((a, b) => b.skipped + b.removed + b.timeouts - (a.skipped + a.removed + a.timeouts) || b.played - a.played),
    truncated: rows.length >= 5000,
  });
}
