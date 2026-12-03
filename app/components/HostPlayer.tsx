"use client";

import { useCallback, useEffect, useState } from "react";

type Device = { id: string; name: string; type: string; is_active: boolean };
type PlayerData = {
  status: "ok" | "no-token" | "no-device" | "off";
  jukebox?: { enabled: boolean; deviceId: string | null; note: string | null };
  isPlaying?: boolean;
  volume?: number | null;
  device?: string | null;
  devices: Device[];
};

// Host controls for the Spotify app on the speaker device (Spotify Connect).
export default function HostPlayer() {
  const [data, setData] = useState<PlayerData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [volume, setVolume] = useState(50);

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

  const btn = "flex-1 bg-zinc-800 hover:bg-zinc-700 transition rounded-full py-3 text-sm font-medium";

  const on = !!data?.jukebox?.enabled;
  const speaker = data?.devices.find((d) => d.id === data.jukebox?.deviceId);

  return (
    <div className="mt-4">
      <div className={`rounded-2xl p-4 mb-4 border ${on ? "border-green-500/40 bg-green-500/5" : "border-zinc-700 bg-zinc-900"}`}>
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-sm font-semibold">{on ? "Jukebox is ON" : "Jukebox is OFF"}</p>
            <p className="text-xs text-zinc-400">
              {on
                ? `Controlling only ${speaker?.name ?? "the speaker device"}. It switches itself off if you play Spotify somewhere else or disconnect.`
                : "Your Spotify is untouched. Nothing is played, queued or skipped on it."}
            </p>
          </div>
          <button
            disabled={!on && !data?.jukebox?.deviceId}
            onClick={() => act(on ? "jukebox_off" : "jukebox_on")}
            className={`shrink-0 rounded-full px-4 py-2 text-sm font-bold disabled:opacity-40 ${
              on ? "bg-zinc-800 hover:bg-zinc-700 text-white" : "bg-green-500 hover:bg-green-400 text-black"
            }`}
          >
            {on ? "Turn off" : "Start jukebox"}
          </button>
        </div>
        {!on && !data?.jukebox?.deviceId && (
          <p className="text-xs text-zinc-500 mt-2">Choose the speaker device below first.</p>
        )}
        {data?.jukebox?.note && !on && <p className="text-xs text-amber-400 mt-2">{data.jukebox.note}</p>}
      </div>

      {data?.status === "no-token" && (
        <p className="text-sm text-red-400 mb-3">Spotify login expired. Log out and log back in.</p>
      )}

      <div className="mb-3">
        <label className="block text-xs text-zinc-500 mb-1">Speaker device</label>
        {data && data.devices.length > 0 ? (
          <select
            value={data.jukebox?.deviceId ?? ""}
            onChange={(e) => e.target.value && act("device", e.target.value)}
            className="w-full bg-zinc-900 border border-zinc-700 rounded-full px-4 py-2 text-sm outline-none focus:border-green-500"
          >
            <option value="">Choose a device…</option>
            {data.devices.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name} ({d.type}){d.is_active ? " · active" : ""}
              </option>
            ))}
          </select>
        ) : (
          <p className="text-sm text-zinc-500">
            No devices found. Open the Spotify app on the speaker device and play anything for a second.
          </p>
        )}
      </div>

      {on && (<>
      <div className="flex gap-3">
        <button className={btn} onClick={() => act("previous")}>⏮ Prev</button>
        <button
          className="flex-1 bg-green-500 hover:bg-green-400 transition rounded-full py-3 text-sm font-bold text-black"
          onClick={() => act(data?.isPlaying ? "pause" : "play")}
        >
          {data?.isPlaying ? "⏸ Pause" : "▶ Play"}
        </button>
        <button className={btn} onClick={() => act("next")}>Next ⏭</button>
      </div>

      <div className="flex items-center gap-3 px-1 pt-3">
        <span className="text-zinc-400 text-sm" aria-hidden="true">{volume === 0 ? "🔇" : "🔊"}</span>
        <input
          type="range"
          min={0}
          max={100}
          value={volume}
          onChange={(e) => setVolume(Number(e.target.value))}
          onPointerUp={() => act("volume", volume)}
          onKeyUp={() => act("volume", volume)}
          className="flex-1 accent-green-500"
        />
        <span className="text-zinc-400 text-sm tabular-nums w-8 text-right">{volume}</span>
      </div>
      </>)}

      {error && <p className="text-sm text-red-400 mt-3">{error}</p>}
    </div>
  );
}
