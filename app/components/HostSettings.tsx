"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

type Props = { roomCode: string };

const card = "flex flex-col gap-2.5 rounded-[20px] border border-white/[0.08] bg-surface p-4";

export default function HostSettings({ roomCode }: Props) {
  const [playlist, setPlaylist] = useState("");
  const [maxPerUser, setMaxPerUser] = useState(10);
  const [saving, setSaving] = useState<"playlist" | "limit" | null>(null);
  const [message, setMessage] = useState<{ text: string; ok: boolean } | null>(null);

  useEffect(() => {
    if (!roomCode) return;
    fetch(`/api/rooms?code=${roomCode}`)
      .then((r) => r.json())
      .then((room) => {
        if (room.fallback_playlist_id) setPlaylist(`spotify:playlist:${room.fallback_playlist_id}`);
        if (room.max_per_user) setMaxPerUser(room.max_per_user);
      });
  }, [roomCode]);

  async function save(which: "playlist" | "limit") {
    setSaving(which);
    setMessage(null);
    const res = await fetch("/api/rooms", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(which === "playlist" ? { fallback_playlist_id: playlist } : { max_per_user: maxPerUser }),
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

      {message && <p role="status" className={`px-1 text-sm ${message.ok ? "text-accent-fg" : "text-danger-fg"}`}>{message.text}</p>}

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
