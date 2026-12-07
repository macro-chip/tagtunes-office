"use client";

import { useCallback, useEffect, useState } from "react";
import { signIn } from "next-auth/react";
import Art from "@/app/components/ui/Art";
import type { VotesApi } from "@/hooks/useVotes";

type Device = { id: string; name: string; type: string; is_active: boolean };
type PlayerData = {
  status: "ok" | "no-token" | "no-device" | "off";
  isPlaying?: boolean;
  progressMs?: number;
  durationMs?: number;
  volume?: number | null;
  device?: string | null;
  track: { name: string; artists: string; image: string | null } | null;
  source?: "queue" | "fill";
  addedBy?: string | null;
  devices: Device[];
  jukebox?: { enabled: boolean; deviceId: string | null; note: string | null };
};

const mmss = (ms = 0) => `${Math.floor(ms / 60000)}:${String(Math.floor((ms % 60000) / 1000)).padStart(2, "0")}`;

const icon = {
  prev: <svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M19 20 9 12l10-8z" /><rect x="5" y="4" width="2.5" height="16" rx="1" /></svg>,
  next: <svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M5 4l10 8-10 8z" /><rect x="16.5" y="4" width="2.5" height="16" rx="1" /></svg>,
  pause: <svg width="24" height="24" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><rect x="6" y="4" width="4" height="16" rx="1" /><rect x="14" y="4" width="4" height="16" rx="1" /></svg>,
  play: <svg width="24" height="24" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M7 4l13 8-13 8z" /></svg>,
};

const Spinner = () => (
  <svg className="animate-spin" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" aria-hidden="true">
    <path d="M12 3a9 9 0 1 0 9 9" />
  </svg>
);

// Host controls for the Spotify app on the speaker device (Spotify Connect), plus the jukebox on/off switch.
export default function HostPlayer({ votes }: { votes?: VotesApi }) {
  const [data, setData] = useState<PlayerData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [volume, setVolume] = useState(50);
  const [skipping, setSkipping] = useState(false);
  const [skippedNote, setSkippedNote] = useState<string | null>(null);

  const load = useCallback(async () => {
    const res = await fetch("/api/player");
    if (!res.ok) return;
    const d: PlayerData = await res.json();
    setData(d);
    if (typeof d.volume === "number") setVolume(d.volume);
  }, []);

  useEffect(() => {
    const first = setTimeout(load, 0);
    const timer = setInterval(load, 5000);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
    };
  }, [load]);

  async function act(action: string, value?: string | number) {
    const res = await fetch("/api/player", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action, value }),
    });
    const body = await res.json().catch(() => null);
    setError(res.ok ? (body?.status === "no-device" ? body.detail : null) : (body?.error ?? "That didn't work."));
    load();
  }

  // Skip: show it working straight away, then confirm once the new song is really playing.
  async function skip() {
    if (skipping) return;
    const before = data?.track?.name ?? null;
    setSkipping(true);
    setSkippedNote(null);
    setError(null);
    try {
      const res = await fetch("/api/player", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "next" }),
      });
      const body = await res.json().catch(() => null);
      if (!res.ok || body?.ok === false) {
        setError(body?.error ?? "Couldn't skip. Is the speaker on?");
        return;
      }
      // Spotify takes a moment to report the new song.
      for (let i = 0; i < 8; i++) {
        const r = await fetch("/api/player");
        if (r.ok) {
          const d: PlayerData = await r.json();
          setData(d);
          if (d.track && d.track.name !== before) {
            setSkippedNote(`Skipped. Now playing ${d.track.name}`);
            return;
          }
        }
        await new Promise((ok) => setTimeout(ok, 700));
      }
      setSkippedNote("Skipped");
    } finally {
      setSkipping(false);
      setTimeout(() => setSkippedNote(null), 3500);
    }
  }

  const on = !!data?.jukebox?.enabled;
  const speaker = data?.devices.find((d) => d.id === data.jukebox?.deviceId);
  const t = data?.track;
  const pct = data?.durationMs ? Math.min(100, ((data.progressMs ?? 0) / data.durationMs) * 100) : 0;
  const cur = votes?.data.current;

  const status =
    data?.status === "no-token"
      ? { tone: "red", dot: "bg-danger-fg", text: "Spotify login expired." }
      : !on
        ? { tone: "grey", dot: "bg-zinc-500", text: "Jukebox is off. Your Spotify is untouched." }
        : data?.status === "no-device"
          ? { tone: "amber", dot: "bg-warn", text: "Waiting for the speaker. Open Spotify on the speaker device." }
          : { tone: "green", dot: "bg-accent-fg", text: `Connected to ${speaker?.name ?? data?.device ?? "the speaker"}` };

  const statusCls = { red: "text-danger-fg", grey: "text-zinc-400", amber: "text-[#fde68a]", green: "text-accent-fg" }[status.tone];

  return (
    <div className="flex flex-col gap-4">
      {/* on / off */}
      <div className={`rounded-2xl border p-4 ${on ? "border-accent-fg/40 bg-accent-fg/5" : "border-line bg-surface"}`}>
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-sm font-semibold">{on ? "Jukebox is ON" : "Jukebox is OFF"}</p>
            <p className="text-xs leading-snug text-zinc-400">
              {on
                ? `Controlling only ${speaker?.name ?? "the speaker device"}. It switches itself off if you play Spotify somewhere else or disconnect.`
                : "Nothing is played, queued or skipped on your Spotify."}
            </p>
          </div>
          <button
            disabled={!on && !data?.jukebox?.deviceId}
            onClick={() => act(on ? "jukebox_off" : "jukebox_on")}
            className={`h-11 shrink-0 rounded-full px-4 text-sm font-bold disabled:opacity-40 ${on ? "bg-raised text-white hover:bg-line" : "bg-accent text-[#052e16] hover:bg-accent-fg"}`}
          >
            {on ? "Turn off" : "Start jukebox"}
          </button>
        </div>
        {!on && !data?.jukebox?.deviceId && <p className="mt-2 text-xs text-zinc-500">Choose the speaker device below first.</p>}
        {data?.jukebox?.note && !on && <p className="mt-2 text-xs text-warn">{data.jukebox.note}</p>}
      </div>

      {/* now playing + controls */}
      <div className="flex flex-col gap-4 rounded-[20px] border border-white/[0.08] bg-surface p-3 lg:border-0 lg:bg-transparent lg:p-0">
        <div role="status" className={`flex items-center gap-2 text-[13px] ${statusCls}`}>
          <span className={`h-2 w-2 rounded-full ${status.dot}`} aria-hidden="true" />
          <span className="flex-1">{status.text}</span>
          {data?.status === "no-token" && (
            <button onClick={() => signIn("spotify")} className="h-9 rounded-lg bg-raised px-3 text-xs font-semibold text-white">
              Log in again
            </button>
          )}
        </div>

        {on && (
          <>
            <div className="grid grid-cols-[56px_minmax(0,1fr)_56px] items-center gap-3 lg:grid-cols-1">
              <Art src={t?.image} seed={t?.name} className="h-14 w-14 rounded-[10px] lg:h-auto lg:w-full lg:aspect-square lg:rounded-[20px]" />
              <div key={t?.name} className={`flex min-w-0 animate-[track-in_300ms_ease-out] flex-col transition-opacity lg:gap-0.5 ${skipping ? "opacity-40" : ""}`}>
                <span className="truncate text-[15px] font-semibold lg:font-display lg:text-[26px] lg:font-extrabold lg:leading-tight">{skipping ? "Skipping…" : (t?.name ?? "Nothing playing")}</span>
                {t && <span className="truncate text-[13px] text-zinc-400 lg:text-[15px] lg:text-zinc-300">{t.artists}</span>}
                {t && (
                  <span className="truncate text-[13px] text-zinc-400">
                    {data?.source === "queue" ? `Picked by ${data.addedBy ?? "someone"}` : "Fill playlist"} · ▲ {cur?.up ?? 0} ▼ {cur?.down ?? 0}
                  </span>
                )}
              </div>
              <button onClick={() => act(data?.isPlaying ? "pause" : "play")} aria-label={data?.isPlaying ? "Pause" : "Play"} className="flex h-14 w-14 items-center justify-center rounded-full bg-zinc-50 text-bg lg:hidden">
                {data?.isPlaying ? icon.pause : icon.play}
              </button>
            </div>

            <div className="hidden items-center gap-2.5 lg:flex">
              <span className="font-mono text-[11px] text-zinc-400">{mmss(data?.progressMs)}</span>
              <div className="h-1 flex-1 rounded-full bg-[#27272a]"><div className="h-1 rounded-full bg-accent-fg transition-[width] duration-[5000ms] ease-linear" style={{ width: `${pct}%` }} /></div>
              <span className="font-mono text-[11px] text-zinc-400">{mmss(data?.durationMs)}</span>
            </div>

            <div className="hidden items-center justify-center gap-4 lg:flex">
              <button aria-label="Previous" onClick={() => act("previous")} className="flex h-12 w-12 items-center justify-center rounded-full text-zinc-300 hover:bg-raised">{icon.prev}</button>
              <button aria-label={data?.isPlaying ? "Pause" : "Play"} onClick={() => act(data?.isPlaying ? "pause" : "play")} className="flex h-16 w-16 items-center justify-center rounded-full bg-zinc-50 text-bg">
                {data?.isPlaying ? icon.pause : icon.play}
              </button>
              <button aria-label="Next" onClick={skip} disabled={skipping} aria-busy={skipping} className="flex h-12 w-12 items-center justify-center rounded-full text-zinc-300 transition active:scale-90 hover:bg-raised disabled:opacity-70">{skipping ? <Spinner /> : icon.next}</button>
            </div>

            <div className="grid grid-cols-[44px_44px_minmax(0,1fr)] items-center gap-1.5 lg:flex lg:gap-2.5 lg:text-zinc-400">
              <button aria-label="Previous" onClick={() => act("previous")} className="flex h-11 w-11 items-center justify-center rounded-xl bg-raised text-zinc-300 lg:hidden">{icon.prev}</button>
              <button aria-label="Next" onClick={skip} disabled={skipping} aria-busy={skipping} className="flex h-11 w-11 items-center justify-center rounded-xl bg-raised text-zinc-300 transition active:scale-90 disabled:opacity-70 lg:hidden">{skipping ? <Spinner /> : icon.next}</button>
              <div className="flex min-w-0 items-center gap-2.5 lg:flex-1">
                <span aria-hidden="true" className="hidden lg:inline">{volume === 0 ? "🔇" : "🔊"}</span>
                <input
                  type="range"
                  aria-label="Volume"
                  min={0}
                  max={100}
                  value={volume}
                  onChange={(e) => setVolume(Number(e.target.value))}
                  onPointerUp={() => act("volume", volume)}
                  onKeyUp={() => act("volume", volume)}
                  className="w-full flex-1 accent-accent-fg"
                />
                <span className="hidden w-6 font-mono text-xs lg:inline">{volume}</span>
              </div>
            </div>
          </>
        )}

        <label className="flex flex-col gap-1.5">
          <span className="text-xs text-zinc-400">Speaker</span>
          {data && data.devices.length > 0 ? (
            <select
              aria-label="Speaker"
              value={data.jukebox?.deviceId ?? ""}
              onChange={(e) => e.target.value && act("device", e.target.value)}
              className="h-11 rounded-xl border border-line bg-surface px-3 text-sm lg:bg-surface"
            >
              <option value="">Choose a device…</option>
              {data.devices.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name} ({d.type}){d.is_active ? " · active" : ""}
                </option>
              ))}
            </select>
          ) : (
            <span className="text-sm text-zinc-500">No devices found. Open the Spotify app on the speaker device and play anything for a second.</span>
          )}
        </label>

        {skippedNote && <p role="status" className="animate-[track-in_300ms_ease-out] text-sm text-accent-fg">✓ {skippedNote}</p>}
        {error && <p role="alert" className="text-sm text-danger-fg">{error}</p>}
      </div>
    </div>
  );
}
