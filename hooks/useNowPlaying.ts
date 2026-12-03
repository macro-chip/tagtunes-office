"use client";

import { useEffect, useState } from "react";

export type NowPlayingData = {
  status: "ok" | "no-token" | "no-device" | "off";
  isPlaying?: boolean;
  progressMs?: number;
  durationMs?: number;
  track: { name: string; artists: string; image: string | null } | null;
  source?: "queue" | "fill";
  addedBy?: string | null;
  itemId?: string | null;
  note?: string | null;
};

// What's playing right now, refreshed every 5 seconds.
export function useNowPlaying(roomCode: string | null): NowPlayingData | null {
  const [np, setNp] = useState<NowPlayingData | null>(null);

  useEffect(() => {
    if (!roomCode) return;
    let alive = true;
    const load = () =>
      fetch(`/api/now-playing?room=${roomCode}`)
        .then((r) => r.json())
        .then((d) => alive && setNp(d))
        .catch(() => {});
    load();
    const timer = setInterval(load, 5000);
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, [roomCode]);

  return np;
}
