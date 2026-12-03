"use client";

import { useCallback, useEffect, useState } from "react";
import { useSession } from "next-auth/react";

type Ev = { id: string; when: string; event: string; person: string; user_id: string | null; track_name: string | null; artist: string | null; actor_name: string; note: string | null };
type Person = { user_id: string; name: string; queued: number; played: number; removed: number; skipped: number; timeouts: number; up: number; down: number };
type SongVote = { when: string; song: string; artist: string; picked_by: string; up: number; down: number };

const day = (d: Date) => d.toISOString().slice(0, 10);

export default function ReportPage() {
  const { data: session, status } = useSession();
  const [from, setFrom] = useState(() => day(new Date(Date.now() - 7 * 864e5)));
  const [to, setTo] = useState(() => day(new Date()));
  const [user, setUser] = useState("");
  const [events, setEvents] = useState<Ev[]>([]);
  const [people, setPeople] = useState<Person[]>([]);
  const [songVotes, setSongVotes] = useState<SongVote[]>([]);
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
  }, [qs]);

  useEffect(() => {
    if (session?.user?.spotifyId) setTimeout(load, 0);
  }, [session, load]);

  if (status === "loading") return <main className="p-8 text-zinc-400">Loading…</main>;
  if (!session?.user?.spotifyId) return <main className="p-8 text-zinc-400">Reports are for the host only. Log in as host on the home page first.</main>;

  const input = "bg-zinc-800 rounded-lg px-3 py-2 text-sm";
  return (
    <main className="max-w-6xl mx-auto p-6 text-white">
      <h1 className="text-2xl font-bold mb-1">Jukebox report</h1>
      <p className="text-sm text-zinc-400 mb-4">Who queued, played, skipped and was removed or timed out. Times are New Zealand time. Contains staff names: handle as confidential.</p>

      <div className="flex flex-wrap gap-3 items-end mb-6">
        <label className="text-xs text-zinc-400 flex flex-col gap-1">From<input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className={input} /></label>
        <label className="text-xs text-zinc-400 flex flex-col gap-1">To<input type="date" value={to} onChange={(e) => setTo(e.target.value)} className={input} /></label>
        <label className="text-xs text-zinc-400 flex flex-col gap-1">Person<select value={user} onChange={(e) => setUser(e.target.value)} className={input}>
          <option value="">Everyone</option>
          {people.map((p) => <option key={p.user_id} value={p.user_id}>{p.name}</option>)}
        </select></label>
        <button onClick={load} className="bg-green-500 text-black font-bold px-4 py-2 rounded-lg text-sm">{loading ? "Loading…" : "Update"}</button>
        <a href={`/api/report?${qs()}&format=csv`} className="bg-zinc-700 px-4 py-2 rounded-lg text-sm">Download CSV</a>
      </div>

      {error && <p className="text-red-400 mb-4">{error}</p>}

      <h2 className="font-semibold mb-2">By person</h2>
      <table className="w-full text-sm mb-8">
        <thead className="text-left text-zinc-400"><tr><th className="py-1">Person</th><th>Queued</th><th>Played</th><th>Skipped</th><th>Removed</th><th>Timeouts / bans</th><th>👍 on picks</th><th>👎 on picks</th></tr></thead>
        <tbody>{people.map((p) => (
          <tr key={p.user_id} className="border-t border-zinc-800 cursor-pointer hover:bg-zinc-900" onClick={() => setUser(p.user_id)}>
            <td className="py-1.5">{p.name}</td><td>{p.queued}</td><td>{p.played}</td><td>{p.skipped}</td><td>{p.removed}</td><td>{p.timeouts}</td><td>{p.up}</td><td>{p.down}</td>
          </tr>))}
        </tbody>
      </table>

      <div className="flex items-center gap-3 mb-2">
        <h2 className="font-semibold">Song votes ({songVotes.length})</h2>
        <a href={`/api/report?${qs()}&format=csv-votes`} className="text-xs text-zinc-400 underline">Download votes CSV</a>
      </div>
      <table className="w-full text-sm mb-8">
        <thead className="text-left text-zinc-400"><tr><th className="py-1">Last vote</th><th>Song</th><th>Picked by</th><th>👍</th><th>👎</th></tr></thead>
        <tbody>{songVotes.map((s, i) => (
          <tr key={i} className="border-t border-zinc-800">
            <td className="py-1.5 whitespace-nowrap pr-3">{s.when}</td>
            <td className="pr-3">{s.song}<span className="text-zinc-400"> — {s.artist}</span></td><td className="pr-3">{s.picked_by}</td><td>{s.up}</td><td>{s.down}</td>
          </tr>))}
        </tbody>
      </table>

      <h2 className="font-semibold mb-2">Every event ({events.length})</h2>
      <table className="w-full text-sm">
        <thead className="text-left text-zinc-400"><tr><th className="py-1">When</th><th>Event</th><th>Person</th><th>Song</th><th>Done by</th><th>Note</th></tr></thead>
        <tbody>{events.map((e) => (
          <tr key={e.id} className="border-t border-zinc-800 align-top">
            <td className="py-1.5 whitespace-nowrap pr-3">{e.when}</td><td className="pr-3">{e.event}</td><td className="pr-3">{e.person}</td>
            <td className="pr-3">{e.track_name}{e.artist ? <span className="text-zinc-400"> — {e.artist}</span> : null}</td><td className="pr-3">{e.actor_name}</td><td className="text-zinc-400">{e.note}</td>
          </tr>))}
        </tbody>
      </table>
    </main>
  );
}
