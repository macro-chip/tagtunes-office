"use client";

import { useCallback, useEffect, useState } from "react";
import Avatar from "@/app/components/ui/Avatar";
import Sheet from "@/app/components/ui/Sheet";

type Person = {
  user_id: string;
  name: string;
  blocked: { until: string; permanent: boolean } | null;
  limit: number | null;
  waiting: number;
  admin: boolean;
  permanentAdmin: boolean;
};

const when = (iso: string) =>
  new Date(iso).toLocaleTimeString("en-NZ", { timeZone: "Pacific/Auckland", hour: "numeric", minute: "2-digit" });

const ghost = "h-11 rounded-xl border border-line px-3.5 text-sm text-zinc-300 transition hover:bg-raised";
const solid = "h-11 rounded-xl bg-raised px-4 text-sm font-semibold transition hover:bg-line disabled:opacity-40";

// Host-only: find people, block or time them out, set personal limits, make admins.
// `compact` is the narrow desktop column (no "add admin" box, shorter).
export default function HostPeople({ compact = false }: { compact?: boolean }) {
  const [people, setPeople] = useState<Person[]>([]);
  const [roomLimit, setRoomLimit] = useState(10);
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState<"all" | "admins" | "restricted">("all");
  const [open, setOpen] = useState<string | null>(null);
  const [message, setMessage] = useState("");
  const [newAdminId, setNewAdminId] = useState("");
  // armed two-tap buttons disarm after 4 seconds
  const [armed, setArmed] = useState<string | null>(null);
  const [minutes, setMinutes] = useState(60);
  const [limitText, setLimitText] = useState("");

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
    setArmed(null);
    await load();
  }

  function arm(key: string) {
    setArmed(key);
    setTimeout(() => setArmed((a) => (a === key ? null : a)), 4000);
  }

  const counts = {
    all: people.length,
    admins: people.filter((p) => p.admin).length,
    restricted: people.filter((p) => p.blocked).length,
  };
  const needle = q.trim().toLowerCase();
  const shown = people.filter(
    (p) =>
      (filter === "all" || (filter === "admins" ? p.admin : !!p.blocked)) && (!needle || p.name.toLowerCase().includes(needle))
  );
  const person = people.find((p) => p.user_id === open) ?? null;

  const status = (p: Person) =>
    p.blocked
      ? { text: p.blocked.permanent ? "Banned from queueing" : `Timeout until ${when(p.blocked.until)}`, cls: p.blocked.permanent ? "text-danger-fg" : "text-warn" }
      : { text: `${p.waiting} of ${p.limit ?? roomLimit} queued${p.limit ? " · personal limit" : ""}`, cls: "text-zinc-400" };

  return (
    <div className="flex flex-col gap-3">
      {!compact && (
        <>
          <h2 className="px-1 font-display text-[28px] font-extrabold leading-none tracking-tight">People</h2>
          <div className="flex gap-2">
            <input
              value={newAdminId}
              onChange={(e) => setNewAdminId(e.target.value.trim().toUpperCase())}
              aria-label="Slack member ID"
              placeholder="Add admin by Slack member ID"
              className="h-11 min-w-0 flex-1 rounded-xl border border-line bg-surface px-3 font-mono text-[13px]"
            />
            <button
              className={solid}
              disabled={!/^[UW][A-Z0-9]{2,20}$/.test(newAdminId)}
              onClick={() => act(`slack:${newAdminId}`, { action: "make_admin" }).then(() => setNewAdminId(""))}
            >
              Add
            </button>
          </div>
        </>
      )}
      {compact && <h2 className="font-display text-[22px] font-bold">People</h2>}

      <div className="flex h-11 items-center gap-2 rounded-xl border border-line bg-surface px-3">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#a1a1aa" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true">
          <circle cx="11" cy="11" r="7" />
          <path d="m20 20-3.5-3.5" />
        </svg>
        <input
          aria-label="Find a person"
          placeholder="Find a person"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          className="min-w-0 flex-1 bg-transparent text-[15px] outline-none"
        />
      </div>

      <div className="flex flex-wrap gap-1.5">
        {(
          [
            ["all", "All"],
            ["admins", "Admins"],
            ["restricted", "Timeouts & bans"],
          ] as const
        ).map(([k, label]) => (
          <button
            key={k}
            aria-pressed={filter === k}
            onClick={() => setFilter(k)}
            className={`h-9 rounded-full px-3 text-[13px] font-medium transition ${filter === k ? "bg-zinc-50 text-bg" : "bg-raised text-zinc-300"}`}
          >
            {label} {counts[k]}
          </button>
        ))}
      </div>

      {message && <p role="alert" className="text-sm text-danger-fg">{message}</p>}

      <ul className="flex flex-col gap-2">
        {shown.map((p) => {
          const s = status(p);
          return (
            <li key={p.user_id} className="grid grid-cols-[36px_minmax(0,1fr)_auto_44px] items-center gap-2.5 rounded-2xl border border-white/[0.06] bg-surface py-2.5 pl-3 pr-2.5">
              <Avatar name={p.name} size={36} />
              <div className="flex min-w-0 flex-col">
                <span className="flex items-center gap-1.5 text-[15px] font-medium">
                  <span className="truncate">{p.name}</span>
                  {p.admin && <span className="rounded border border-accent-fg/40 px-1.5 py-px text-[10px] font-semibold tracking-wide text-accent-fg">ADMIN</span>}
                </span>
                <span className={`truncate text-xs ${s.cls}`}>{s.text}</span>
              </div>
              {p.blocked ? (
                <button className={solid} onClick={() => act(p.user_id, { action: "unblock" })}>
                  {p.blocked.permanent ? "Unban" : "End timeout"}
                </button>
              ) : (
                <button className={ghost} onClick={() => { setMinutes(60); setLimitText(""); setOpen(p.user_id); }}>
                  Timeout ▾
                </button>
              )}
              <button
                aria-label={`More actions for ${p.name}`}
                onClick={() => { setMinutes(60); setLimitText(""); setOpen(p.user_id); }}
                className="flex h-11 w-11 items-center justify-center rounded-xl text-xl text-zinc-400 hover:bg-raised"
              >
                ⋯
              </button>
            </li>
          );
        })}
      </ul>
      {shown.length === 0 && <p className="py-6 text-center text-sm text-zinc-400">{people.length === 0 ? "No one yet. People appear once they queue a song." : "No one matches that."}</p>}

      {person && (
        <Sheet label={`Actions for ${person.name}`} onClose={() => { setOpen(null); setArmed(null); }}>
          <div className="flex items-center gap-3">
            <Avatar name={person.name} size={44} />
            <div className="flex flex-col">
              <span className="font-display text-xl font-bold">{person.name}</span>
              <span className="text-[13px] text-zinc-400">{status(person).text}</span>
            </div>
          </div>

          {!person.blocked && (
            <div className="flex flex-col gap-1.5">
              <span className="text-xs font-semibold tracking-wider text-zinc-400">TIMEOUT</span>
              <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-2">
                <select
                  aria-label="Timeout length"
                  value={minutes}
                  onChange={(e) => setMinutes(Number(e.target.value))}
                  className="h-11 rounded-xl border border-line bg-bg px-3 text-[15px]"
                >
                  <option value={15}>15 min</option>
                  <option value={60}>1 h</option>
                  <option value={240}>4 h</option>
                  <option value={1440}>24 h</option>
                </select>
                <button className="h-11 rounded-xl bg-zinc-50 px-[18px] text-[15px] font-semibold text-bg" onClick={() => act(person.user_id, { action: "timeout", minutes }).then(() => setOpen(null))}>
                  Timeout
                </button>
              </div>
            </div>
          )}

          <div className="flex flex-col gap-1.5">
            <span className="text-xs font-semibold tracking-wider text-zinc-400">PERSONAL LIMIT</span>
            <div className="grid grid-cols-[minmax(0,1fr)_auto_auto] gap-2">
              <input
                aria-label="Personal song limit"
                inputMode="numeric"
                placeholder={String(person.limit ?? roomLimit)}
                value={limitText}
                onChange={(e) => setLimitText(e.target.value.replace(/\D/g, "").slice(0, 2))}
                className="h-11 min-w-0 rounded-xl border border-line bg-bg px-3 font-mono text-[15px]"
              />
              <button className={solid} disabled={!limitText} onClick={() => act(person.user_id, { action: "limit", limit: Number(limitText) }).then(() => setLimitText(""))}>
                Set
              </button>
              {person.limit !== null && (
                <button className={ghost} onClick={() => act(person.user_id, { action: "limit", limit: null })}>
                  Reset to {roomLimit}
                </button>
              )}
            </div>
          </div>

          {person.permanentAdmin ? (
            <p className="rounded-xl bg-raised px-3.5 py-3 text-[15px] text-zinc-300">Admin · Set in Vercel</p>
          ) : person.admin ? (
            <button className="h-12 rounded-xl bg-raised px-3.5 text-left text-[15px]" onClick={() => act(person.user_id, { action: "remove_admin" })}>
              Remove admin
            </button>
          ) : (
            <button
              className={`h-12 rounded-xl px-3.5 text-left text-[15px] ${armed === `admin:${person.user_id}` ? "bg-accent font-semibold text-[#052e16]" : "bg-raised"}`}
              onClick={() => (armed === `admin:${person.user_id}` ? act(person.user_id, { action: "make_admin", name: person.name }) : arm(`admin:${person.user_id}`))}
            >
              {armed === `admin:${person.user_id}` ? `Tap again to make ${person.name} an admin` : "Make admin"}
            </button>
          )}

          {!person.blocked?.permanent && (
            <button
              className={`h-12 rounded-xl border text-[15px] font-semibold transition ${
                armed === `ban:${person.user_id}` ? "border-[#dc2626] bg-[#dc2626] text-white" : "border-danger-fg/45 text-danger-fg"
              }`}
              onClick={() => (armed === `ban:${person.user_id}` ? act(person.user_id, { action: "ban" }).then(() => setOpen(null)) : arm(`ban:${person.user_id}`))}
            >
              {armed === `ban:${person.user_id}` ? `Tap again to ban ${person.name}` : "Ban from queueing"}
            </button>
          )}
        </Sheet>
      )}
    </div>
  );
}
