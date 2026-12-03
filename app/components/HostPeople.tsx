"use client";

import { useCallback, useEffect, useState } from "react";

type Person = {
  user_id: string;
  name: string;
  blocked: { until: string; permanent: boolean } | null;
  limit: number | null;
  admin: boolean;
  permanentAdmin: boolean;
};

const when = (iso: string) =>
  new Date(iso).toLocaleString("en-NZ", { timeZone: "Pacific/Auckland", hour: "numeric", minute: "2-digit", day: "numeric", month: "short" });

// Host-only: block, time out, or set personal limits for the people who use the jukebox.
export default function HostPeople() {
  const [people, setPeople] = useState<Person[]>([]);
  const [roomLimit, setRoomLimit] = useState(10);
  const [minutes, setMinutes] = useState<Record<string, number>>({});
  const [limits, setLimits] = useState<Record<string, string>>({});
  const [confirmBan, setConfirmBan] = useState<string | null>(null);
  const [confirmAdmin, setConfirmAdmin] = useState<string | null>(null);
  const [newAdminId, setNewAdminId] = useState("");
  const [message, setMessage] = useState("");

  const load = useCallback(async () => {
    const res = await fetch("/api/people");
    if (!res.ok) return setMessage("Couldn't load people.");
    const d = await res.json();
    setPeople(d.people);
    setRoomLimit(d.roomLimit);
  }, []);

  useEffect(() => {
    const t = setTimeout(load, 0);
    return () => clearTimeout(t);
  }, [load]);

  async function act(user_id: string, body: Record<string, unknown>) {
    setMessage("");
    const res = await fetch("/api/people", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ user_id, ...body }),
    });
    if (!res.ok) setMessage((await res.json().catch(() => ({}))).error ?? "That didn't work.");
    setConfirmBan(null);
    setConfirmAdmin(null);
    await load();
  }

  const btn = "text-xs border border-zinc-700 rounded-full px-3 py-1.5 transition hover:text-white hover:border-zinc-400";

  return (
    <div className="flex flex-col gap-3">
      <p className="text-xs text-zinc-500">
        People appear here after they queue a song. The room limit is {roomLimit}; a personal limit replaces it for that person.
      </p>
      {message && <p className="text-sm text-red-400">{message}</p>}

      <div className="bg-zinc-900 rounded-xl p-3 flex flex-col gap-2">
        <p className="text-sm font-medium">Add an admin by Slack member ID</p>
        <p className="text-xs text-zinc-500">
          Admins can skip songs and block people from Slack. In Slack open their profile, click the three dots, then Copy member ID.
        </p>
        <div className="flex gap-2">
          <input
            value={newAdminId}
            onChange={(e) => setNewAdminId(e.target.value.trim().toUpperCase())}
            placeholder="U0B4ELB1XB3"
            className="bg-zinc-800 rounded-full text-xs px-3 py-1.5 flex-1"
          />
          <button
            className={btn}
            disabled={!/^[UW][A-Z0-9]{2,20}$/.test(newAdminId)}
            onClick={() => act(`slack:${newAdminId}`, { action: "make_admin" }).then(() => setNewAdminId(""))}
          >
            Add admin
          </button>
        </div>
      </div>

      {people.length === 0 && <p className="text-sm text-zinc-500 italic">No one yet.</p>}

      {people.map((p) => (
        <div key={p.user_id} className="bg-zinc-900 rounded-xl p-3 flex flex-col gap-2">
          <div className="flex items-center justify-between gap-2">
            <p className="text-sm font-medium truncate">
              {p.name}
              {p.admin && <span className="ml-2 text-[10px] uppercase tracking-wider text-green-500">Admin</span>}
            </p>
            {p.blocked ? (
              <span className="text-[11px] text-red-400 shrink-0">
                {p.blocked.permanent ? "Banned" : `Timeout until ${when(p.blocked.until)}`}
              </span>
            ) : (
              <span className="text-[11px] text-zinc-500 shrink-0">Limit {p.limit ?? roomLimit}{p.limit ? " (personal)" : ""}</span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {p.blocked ? (
              <button className={btn} onClick={() => act(p.user_id, { action: "unblock" })}>
                {p.blocked.permanent ? "Unban" : "End timeout"}
              </button>
            ) : (
              <>
                <select
                  value={minutes[p.user_id] ?? 60}
                  onChange={(e) => setMinutes({ ...minutes, [p.user_id]: Number(e.target.value) })}
                  className="bg-zinc-800 rounded-full text-xs px-2 py-1.5"
                >
                  <option value={15}>15 min</option>
                  <option value={60}>1 hour</option>
                  <option value={240}>4 hours</option>
                  <option value={1440}>24 hours</option>
                </select>
                <button className={btn} onClick={() => act(p.user_id, { action: "timeout", minutes: minutes[p.user_id] ?? 60 })}>
                  Timeout
                </button>
                <button
                  className={`${btn} ${confirmBan === p.user_id ? "border-red-500 text-red-500 bg-red-500/10" : "hover:border-red-500 hover:text-red-500"}`}
                  onClick={() => (confirmBan === p.user_id ? act(p.user_id, { action: "ban" }) : setConfirmBan(p.user_id))}
                >
                  {confirmBan === p.user_id ? "Tap again to ban" : "Ban"}
                </button>
              </>
            )}

            {p.permanentAdmin ? (
              <span className="text-[11px] text-zinc-500">Set in Vercel</span>
            ) : p.admin ? (
              <button className={btn} onClick={() => act(p.user_id, { action: "remove_admin" })}>
                Remove admin
              </button>
            ) : (
              <button
                className={`${btn} ${confirmAdmin === p.user_id ? "border-green-500 text-green-500 bg-green-500/10" : ""}`}
                onClick={() => (confirmAdmin === p.user_id ? act(p.user_id, { action: "make_admin", name: p.name }) : setConfirmAdmin(p.user_id))}
              >
                {confirmAdmin === p.user_id ? "Tap again to make admin" : "Make admin"}
              </button>
            )}

            <span className="text-zinc-700">|</span>
            <input
              type="number"
              min={1}
              max={50}
              placeholder={String(p.limit ?? roomLimit)}
              value={limits[p.user_id] ?? ""}
              onChange={(e) => setLimits({ ...limits, [p.user_id]: e.target.value })}
              className="bg-zinc-800 rounded-full text-xs px-3 py-1.5 w-16"
            />
            <button
              className={btn}
              disabled={!limits[p.user_id]}
              onClick={() => act(p.user_id, { action: "limit", limit: Number(limits[p.user_id]) }).then(() => setLimits({ ...limits, [p.user_id]: "" }))}
            >
              Set limit
            </button>
            {p.limit !== null && (
              <button className={btn} onClick={() => act(p.user_id, { action: "limit", limit: null })}>
                Reset
              </button>
            )}
          </div>
        </div>
      ))}
    </div>
  );
}
