"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useSession } from "next-auth/react";

type Props = { roomCode: string };

const card = "flex flex-col gap-2.5 rounded-[20px] border border-white/[0.08] bg-surface p-4";

export default function HostSettings({ roomCode }: Props) {
  const { data: session } = useSession();
  const [playlist, setPlaylist] = useState("");
  const [maxPerUser, setMaxPerUser] = useState(10);
  const [saving, setSaving] = useState<"playlist" | "limit" | "hours" | null>(null);
  const [hours, setHours] = useState({ enabled: true, start: "08:30", end: "17:30", days: [1, 2, 3, 4, 5] });
  const [message, setMessage] = useState<{ text: string; ok: boolean } | null>(null);

  useEffect(() => {
    if (!roomCode) return;
    fetch(`/api/rooms?code=${roomCode}`)
      .then((r) => r.json())
      .then((room) => {
        if (room.fallback_playlist_id) setPlaylist(`spotify:playlist:${room.fallback_playlist_id}`);
        if (room.max_per_user) setMaxPerUser(room.max_per_user);
        setHours({
          enabled: room.hours_enabled ?? true,
          start: room.hours_start ?? "08:30",
          end: room.hours_end ?? "17:30",
          days: room.hours_days ?? [1, 2, 3, 4, 5],
        });
      });
  }, [roomCode]);

  async function save(which: "playlist" | "limit" | "hours") {
    setSaving(which);
    setMessage(null);
    const res = await fetch("/api/rooms", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(
        which === "playlist"
          ? { fallback_playlist_id: playlist }
          : which === "limit"
            ? { max_per_user: maxPerUser }
            : { hours_enabled: hours.enabled, hours_start: hours.start, hours_end: hours.end, hours_days: hours.days }
      ),
    });
    const body = await res.json().catch(() => null);
    if (res.ok) {
      if (which === "playlist") setPlaylist(body.fallback_playlist_id ? `spotify:playlist:${body.fallback_playlist_id}` : "");
      setMessage({ text: "Saved", ok: true });
    } else {
      setMessage({ text: body?.error ?? "Couldn't save", ok: false });
    }
    setSaving(null);
  }

  const step = "flex h-12 w-12 items-center justify-center rounded-xl bg-raised text-xl transition hover:bg-line disabled:opacity-40";

  return (
    <div className="mx-auto flex w-full max-w-xl flex-col gap-3">
      <h2 className="px-1 font-display text-[28px] font-extrabold leading-none tracking-tight">Settings</h2>

      <section className={card}>
        <h3 className="text-base font-semibold">Fill playlist</h3>
        <p className="text-sm leading-snug text-zinc-400">Plays (shuffled) when nobody has queued anything. Paste a Spotify playlist link. Leave blank for silence.</p>
        <input
          aria-label="Fill playlist link"
          value={playlist}
          onChange={(e) => setPlaylist(e.target.value)}
          placeholder="https://open.spotify.com/playlist/…"
          className="h-12 rounded-xl border border-line bg-bg px-3 font-mono text-[13px]"
        />
        <button onClick={() => save("playlist")} disabled={saving !== null} className="h-12 rounded-xl bg-accent text-[15px] font-semibold text-[#052e16] transition hover:bg-accent-fg disabled:opacity-50">
          {saving === "playlist" ? "Saving…" : "Save playlist"}
        </button>
      </section>

      <section className={card}>
        <h3 className="text-base font-semibold">Songs per person</h3>
        <p className="text-sm leading-snug text-zinc-400">
          How many songs each person can have waiting. Personal limits in People override this. You&apos;re not limited, and people take turns so nobody plays back to back.
        </p>
        <div className="grid grid-cols-[48px_minmax(0,1fr)_48px_auto] items-center gap-2">
          <button aria-label="Decrease" className={step} disabled={maxPerUser <= 1} onClick={() => setMaxPerUser((n) => Math.max(1, n - 1))}>−</button>
          <span className="flex h-12 items-center justify-center rounded-xl border border-line bg-bg font-mono text-lg" aria-live="polite">{maxPerUser}</span>
          <button aria-label="Increase" className={step} disabled={maxPerUser >= 20} onClick={() => setMaxPerUser((n) => Math.min(20, n + 1))}>+</button>
          <button onClick={() => save("limit")} disabled={saving !== null} className="h-12 rounded-xl bg-accent px-4 text-[15px] font-semibold text-[#052e16] transition hover:bg-accent-fg disabled:opacity-50">
            {saving === "limit" ? "Saving…" : "Save"}
          </button>
        </div>
      </section>

      <section className={card}>
        <div className="flex items-start justify-between gap-3">
          <div className="flex flex-col gap-1">
            <h3 className="text-base font-semibold">Office hours</h3>
            <p className="text-sm leading-snug text-zinc-400">
              Outside these times (New Zealand time) the jukebox switches itself off and your Spotify goes back to normal. Turning it on by hand after hours works for 2 hours.
            </p>
          </div>
          <button
            role="switch"
            aria-checked={hours.enabled}
            aria-label="Use office hours"
            onClick={() => setHours((h) => ({ ...h, enabled: !h.enabled }))}
            className={`relative h-8 w-14 shrink-0 rounded-full transition ${hours.enabled ? "bg-accent" : "bg-line"}`}
          >
            <span className={`absolute top-1 h-6 w-6 rounded-full bg-white transition-all ${hours.enabled ? "left-7" : "left-1"}`} />
          </button>
        </div>
        {hours.enabled && (
          <>
            <div className="grid grid-cols-2 gap-2">
              <label className="flex flex-col gap-1 text-sm text-zinc-400">
                From
                <input type="time" value={hours.start} onChange={(e) => setHours((h) => ({ ...h, start: e.target.value }))} className="h-12 rounded-xl border border-line bg-bg px-3 font-mono text-base text-zinc-100" />
              </label>
              <label className="flex flex-col gap-1 text-sm text-zinc-400">
                Until
                <input type="time" value={hours.end} onChange={(e) => setHours((h) => ({ ...h, end: e.target.value }))} className="h-12 rounded-xl border border-line bg-bg px-3 font-mono text-base text-zinc-100" />
              </label>
            </div>
            <div className="flex gap-1.5" role="group" aria-label="Days the jukebox runs">
              {["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"].map((label, d) => {
                const on = hours.days.includes(d);
                return (
                  <button
                    key={label}
                    aria-pressed={on}
                    onClick={() => setHours((h) => ({ ...h, days: on ? h.days.filter((x) => x !== d) : [...h.days, d] }))}
                    className={`h-11 flex-1 rounded-xl text-sm font-semibold transition ${on ? "bg-accent text-[#052e16]" : "bg-raised text-zinc-400"}`}
                  >
                    {label}
                  </button>
                );
              })}
            </div>
          </>
        )}
        <button onClick={() => save("hours")} disabled={saving !== null} className="h-12 rounded-xl bg-accent text-[15px] font-semibold text-[#052e16] transition hover:bg-accent-fg disabled:opacity-50">
          {saving === "hours" ? "Saving…" : "Save office hours"}
        </button>
      </section>

      {message && <p role="status" className={`px-1 text-sm ${message.ok ? "text-accent-fg" : "text-danger-fg"}`}>{message.text}</p>}

      <section className={card}>
        <h3 className="text-base font-semibold">Your Slack account</h3>
        {session?.user?.slackLinked ? (
          <>
            <p className="text-sm leading-snug text-zinc-400">Connected as <span className="text-zinc-100">{session.user.name}</span>. Songs you queue here use your Slack name and your Slack song limit and history.</p>
            {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- a full redirect to Slack, not a page */}
            <a href="/api/link-slack?unlink=1" className="flex h-12 items-center justify-center rounded-xl border border-line text-[15px] font-semibold text-zinc-300 transition hover:bg-raised">Disconnect Slack</a>
          </>
        ) : (
          <>
            <p className="text-sm leading-snug text-zinc-400">Connect your Slack so songs you queue from this screen show your Slack name, the same as when you use /jukebox. No second tab needed.</p>
            {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- a full redirect to Slack, not a page */}
            <a href="/api/link-slack" className="flex h-12 items-center justify-center rounded-xl bg-accent text-[15px] font-semibold text-[#052e16] transition hover:bg-accent-fg">Connect Slack</a>
          </>
        )}
      </section>

      <Link href="/report" className="flex items-center justify-between rounded-[20px] border border-white/[0.08] bg-surface p-4 transition hover:bg-raised">
        <span className="flex flex-col gap-1">
          <span className="text-base font-semibold">Report</span>
          <span className="text-sm text-zinc-400">Who queued, played, skipped and was blocked.</span>
        </span>
        <span className="text-xl text-accent-fg" aria-hidden="true">→</span>
      </Link>
    </div>
  );
}
