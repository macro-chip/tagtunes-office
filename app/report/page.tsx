"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useSession } from "next-auth/react";
import ExplicitTag from "@/app/components/ui/ExplicitTag";

type Ev = { id: string; when: string; event: string; person: string; user_id: string | null; track_uri: string | null; track_name: string | null; artist: string | null; actor_name: string; note: string | null };
type Person = { user_id: string; name: string; queued: number; played: number; removed: number; skipped: number; timeouts: number; up: number; down: number };
type SongVote = { when: string; song: string; artist: string; picked_by: string; up: number; down: number };
type Wrapped = {
  plays: number;
  queued: number;
  uniqueSongs: number;
  uniqueArtists: number;
  topSongs: Array<{ song: string; artist: string; plays: number }>;
  topArtists: Array<{ artist: string; plays: number }>;
  busiestDay: { name: string; plays: number } | null;
  busiestHour: { hour: number; plays: number } | null;
  up: number;
  down: number;
  bestRated: SongVote | null;
  explicitPlays: number;
  explicitKnown: number;
  firstPlay: string | null;
  lastPlay: string | null;
};

// Dates are office-local (New Zealand). toISOString() is UTC, which is a day behind NZ in the morning and
// made "today" stop at the previous day, hiding the newest events.
const day = (d: Date) => d.toLocaleDateString("en-CA", { timeZone: "Pacific/Auckland" });
const ago = (days: number) => day(new Date(Date.now() - days * 864e5));
const hourLabel = (h: number) => `${h % 12 === 0 ? 12 : h % 12}${h < 12 ? "am" : "pm"}`;

const PRESETS: Array<[string, () => [string, string]]> = [
  ["7 days", () => [ago(7), ago(0)]],
  ["30 days", () => [ago(30), ago(0)]],
  ["This year", () => [`${new Date().getFullYear()}-01-01`, ago(0)]],
  ["All time", () => ["2020-01-01", ago(0)]],
];

const EVENT_FILTERS: Array<[string, string]> = [
  ["", "All events"],
  ["played", "Played"],
  ["queued", "Queued"],
  ["skipped", "Skipped"],
  ["removed", "Removed"],
  ["timeout", "Timeouts and bans"],
];

const field = "h-10 rounded-lg border border-white/[0.08] bg-zinc-900 px-3 text-sm outline-none focus:border-accent-fg";

function Stat({ label, value, sub }: { label: string; value: React.ReactNode; sub?: React.ReactNode }) {
  return (
    <div className="rounded-2xl border border-white/[0.08] bg-surface p-4">
      <div className="text-xs font-semibold tracking-wide text-zinc-400">{label.toUpperCase()}</div>
      <div className="mt-1 font-display text-2xl font-extrabold tracking-tight">{value}</div>
      {sub && <div className="mt-0.5 truncate text-[13px] text-zinc-400">{sub}</div>}
    </div>
  );
}

function Ranked({ title, rows }: { title: string; rows: Array<{ name: string; sub?: string; plays: number }> }) {
  const max = Math.max(1, ...rows.map((r) => r.plays));
  return (
    <div className="rounded-2xl border border-white/[0.08] bg-surface p-4">
      <h3 className="mb-3 text-xs font-semibold tracking-wide text-zinc-400">{title.toUpperCase()}</h3>
      {rows.length === 0 ? (
        <p className="text-sm text-zinc-500">Nothing played in this period.</p>
      ) : (
        <ol className="flex flex-col gap-2">
          {rows.map((r, i) => (
            <li key={`${r.name}${r.sub}`} className="grid grid-cols-[20px_minmax(0,1fr)_auto] items-center gap-2 text-sm">
              <span className="font-mono text-xs text-zinc-500">{i + 1}</span>
              <div className="min-w-0">
                <div className="truncate">
                  {r.name}
                  {r.sub ? <span className="text-zinc-400"> — {r.sub}</span> : null}
                </div>
                <div className="mt-1 h-1 rounded-full bg-zinc-800">
                  <div className="h-1 rounded-full bg-accent-fg" style={{ width: `${(r.plays / max) * 100}%` }} />
                </div>
              </div>
              <span className="text-zinc-300">{r.plays}×</span>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}

export default function ReportPage() {
  const { data: session, status } = useSession();
  const [from, setFrom] = useState(() => ago(7));
  const [to, setTo] = useState(() => ago(0));
  const [user, setUser] = useState("");
  const [eventType, setEventType] = useState("");
  const [text, setText] = useState("");
  const [events, setEvents] = useState<Ev[]>([]);
  const [people, setPeople] = useState<Person[]>([]);
  const [roster, setRoster] = useState<Array<{ user_id: string; name: string }>>([]);
  const [songVotes, setSongVotes] = useState<SongVote[]>([]);
  const [wrapped, setWrapped] = useState<Wrapped | null>(null);
  const [explicit, setExplicit] = useState<Set<string>>(new Set());
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const qs = useCallback(() => new URLSearchParams({ from, to, ...(user && { user }) }).toString(), [from, to, user]);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    const res = await fetch(`/api/report?${qs()}`);
    const d = await res.json();
    setLoading(false);
    if (!res.ok) return setError(d.error ?? "Could not load the report.");
    setEvents(d.events);
    setPeople(d.people);
    setSongVotes(d.songVotes ?? []);
    setWrapped(d.wrapped ?? null);
    setExplicit(new Set(d.explicitUris ?? []));
    // Keep everyone in the person list, even while one person is selected.
    if (!user) setRoster(d.people.map((p: Person) => ({ user_id: p.user_id, name: p.name })).sort((a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name)));
  }, [qs, user]);

  useEffect(() => {
    if (session?.user?.spotifyId) setTimeout(load, 0);
  }, [session, load]);

  const shown = useMemo(() => {
    const q = text.trim().toLowerCase();
    return events.filter((e) => {
      if (eventType === "timeout" ? !(e.event === "timeout" || e.event === "ban") : eventType && e.event !== eventType) return false;
      if (!q) return true;
      return [e.person, e.track_name, e.artist, e.note, e.actor_name].some((v) => v?.toLowerCase().includes(q));
    });
  }, [events, eventType, text]);

  if (status === "loading") return <main className="p-8 text-zinc-400">Loading…</main>;
  if (!session?.user?.spotifyId) return <main className="p-8 text-zinc-400">Reports are for the host only. Log in as host on the home page first.</main>;

  const who = roster.find((r) => r.user_id === user)?.name;
  const preset = PRESETS.find(([, f]) => f()[0] === from && f()[1] === to)?.[0];

  return (
    <main className="mx-auto max-w-6xl p-4 text-white md:p-6">
      <div className="mb-1 flex items-center gap-3">
        <Link href="/" className="text-sm text-accent-fg hover:underline">← Back to the jukebox</Link>
      </div>
      <h1 className="font-display text-3xl font-extrabold tracking-tight">Jukebox report</h1>
      <p className="mb-5 text-sm text-zinc-400">Who queued, played, skipped and was removed or timed out. Times are New Zealand time. Contains staff names: handle as confidential.</p>

      <div className="mb-6 flex flex-wrap items-end gap-3 rounded-2xl border border-white/[0.08] bg-surface p-4">
        <div className="flex gap-1 rounded-xl bg-zinc-900 p-1">
          {PRESETS.map(([label, f]) => (
            <button
              key={label}
              onClick={() => {
                const [a, b] = f();
                setFrom(a);
                setTo(b);
              }}
              className={`h-8 rounded-lg px-3 text-sm transition ${preset === label ? "bg-[#27272a] font-semibold" : "text-zinc-400 hover:text-zinc-200"}`}
            >
              {label}
            </button>
          ))}
        </div>
        <label className="flex flex-col gap-1 text-xs text-zinc-400">From<input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className={field} /></label>
        <label className="flex flex-col gap-1 text-xs text-zinc-400">To<input type="date" value={to} onChange={(e) => setTo(e.target.value)} className={field} /></label>
        <label className="flex flex-col gap-1 text-xs text-zinc-400">Person
          <select value={user} onChange={(e) => setUser(e.target.value)} className={field}>
            <option value="">Everyone</option>
            {roster.map((p) => <option key={p.user_id} value={p.user_id}>{p.name}</option>)}
          </select>
        </label>
        <button onClick={load} disabled={loading} className="flex h-10 items-center rounded-lg bg-accent px-4 text-sm font-semibold text-[#052e16] hover:bg-accent-fg disabled:opacity-60">{loading ? "Refreshing…" : "Refresh"}</button>
        <span className="flex-1" />
        <a href={`/api/report?${qs()}&format=csv`} className="flex h-10 items-center rounded-lg bg-zinc-800 px-4 text-sm hover:bg-zinc-700">Download CSV</a>
      </div>

      {error && <p className="mb-4 text-red-400">{error}</p>}

      {wrapped && (
        <section className="mb-8">
          <h2 className="mb-3 font-display text-xl font-bold">{who ? `${who}'s wrapped` : "Office wrapped"}</h2>
          <div className="mb-3 grid grid-cols-2 gap-3 md:grid-cols-4">
            <Stat label="Songs played" value={wrapped.plays} sub={`${wrapped.queued} queued`} />
            <Stat label="Different songs" value={wrapped.uniqueSongs} sub={`${wrapped.uniqueArtists} artists`} />
            <Stat label="Busiest day" value={wrapped.busiestDay?.name ?? "–"} sub={wrapped.busiestDay ? `${wrapped.busiestDay.plays} plays` : undefined} />
            <Stat label="Busiest hour" value={wrapped.busiestHour ? hourLabel(wrapped.busiestHour.hour) : "–"} sub={wrapped.busiestHour ? `${wrapped.busiestHour.plays} plays` : undefined} />
            <Stat label="Thumbs up" value={`👍 ${wrapped.up}`} sub={`👎 ${wrapped.down}`} />
            <Stat
              label="Best rated pick"
              value={<span className="block truncate text-lg">{wrapped.bestRated?.song ?? "–"}</span>}
              sub={wrapped.bestRated ? `${wrapped.bestRated.artist} · 👍 ${wrapped.bestRated.up}` : undefined}
            />
            <Stat
              label="Explicit songs"
              value={wrapped.explicitKnown ? `${wrapped.explicitPlays}` : "–"}
              sub={wrapped.explicitKnown ? `of ${wrapped.explicitKnown} plays` : "Couldn't check with Spotify"}
            />
            <Stat label="First to last" value={<span className="block text-base">{wrapped.firstPlay?.split(",")[0] ?? "–"}</span>} sub={wrapped.lastPlay ? `to ${wrapped.lastPlay.split(",")[0]}` : undefined} />
          </div>
          <div className="grid gap-3 md:grid-cols-2">
            <Ranked title="Top songs" rows={wrapped.topSongs.map((s) => ({ name: s.song, sub: s.artist, plays: s.plays }))} />
            <Ranked title="Top artists" rows={wrapped.topArtists.map((a) => ({ name: a.artist, plays: a.plays }))} />
          </div>
        </section>
      )}

      <h2 className="mb-2 font-semibold">By person <span className="text-sm font-normal text-zinc-400">(tap a row to filter)</span></h2>
      <div className="mb-8 overflow-x-auto">
        <table className="w-full min-w-[640px] text-sm">
          <thead className="text-left text-zinc-400"><tr><th className="py-1">Person</th><th>Queued</th><th>Played</th><th>Skipped</th><th>Removed</th><th>Timeouts / bans</th><th>👍 on picks</th><th>👎 on picks</th></tr></thead>
          <tbody>{people.map((p) => (
            <tr key={p.user_id} className={`cursor-pointer border-t border-zinc-800 hover:bg-zinc-900 ${p.user_id === user ? "bg-zinc-900" : ""}`} onClick={() => setUser(p.user_id === user ? "" : p.user_id)}>
              <td className="py-1.5">{p.name}</td><td>{p.queued}</td><td>{p.played}</td><td>{p.skipped}</td><td>{p.removed}</td><td>{p.timeouts}</td><td>{p.up}</td><td>{p.down}</td>
            </tr>))}
          </tbody>
        </table>
      </div>

      <div className="mb-2 flex items-center gap-3">
        <h2 className="font-semibold">Song votes ({songVotes.length})</h2>
        <a href={`/api/report?${qs()}&format=csv-votes`} className="text-xs text-zinc-400 underline">Download votes CSV</a>
      </div>
      <div className="mb-8 overflow-x-auto">
        <table className="w-full min-w-[560px] text-sm">
          <thead className="text-left text-zinc-400"><tr><th className="py-1">Last vote</th><th>Song</th><th>Picked by</th><th>👍</th><th>👎</th></tr></thead>
          <tbody>{songVotes.map((s, i) => (
            <tr key={i} className="border-t border-zinc-800">
              <td className="whitespace-nowrap py-1.5 pr-3">{s.when}</td>
              <td className="pr-3">{s.song}<span className="text-zinc-400"> — {s.artist}</span></td><td className="pr-3">{s.picked_by}</td><td>{s.up}</td><td>{s.down}</td>
            </tr>))}
          </tbody>
        </table>
      </div>

      <div className="mb-2 flex flex-wrap items-center gap-3">
        <h2 className="font-semibold">Events ({shown.length}{shown.length !== events.length ? ` of ${events.length}` : ""})</h2>
        <select value={eventType} onChange={(e) => setEventType(e.target.value)} className={`${field} h-9`} aria-label="Event type">
          {EVENT_FILTERS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </select>
        <input type="search" value={text} onChange={(e) => setText(e.target.value)} placeholder="Search person, song or note" aria-label="Search events" className={`${field} h-9 w-64`} />
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[720px] text-sm">
          <thead className="text-left text-zinc-400"><tr><th className="py-1">When</th><th>Event</th><th>Person</th><th>Song</th><th>Done by</th><th>Note</th></tr></thead>
          <tbody>{shown.map((e) => (
            <tr key={e.id} className="border-t border-zinc-800 align-top">
              <td className="whitespace-nowrap py-1.5 pr-3">{e.when}</td><td className="pr-3">{e.event}</td><td className="pr-3">{e.person}</td>
              <td className="pr-3">
                {e.track_name}
                {e.artist ? <span className="text-zinc-400"> — {e.artist}</span> : null}
                {e.track_uri && explicit.has(e.track_uri) ? <ExplicitTag className="ml-1.5 align-middle" /> : null}
              </td>
              <td className="pr-3">{e.actor_name}</td><td className="text-zinc-400">{e.note}</td>
            </tr>))}
          </tbody>
        </table>
      </div>
    </main>
  );
}
