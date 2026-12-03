"use client";

import { useEffect, useState } from "react";
import VoteButtons from "@/app/components/VoteButtons";
import type { VotesApi } from "@/hooks/useVotes";

type NowPlayingData = {
  status: "ok" | "no-token" | "no-device" | "off";
  note?: string | null;
  isPlaying?: boolean;
  track: { name: string; artists: string; image: string | null } | null;
  source?: "queue" | "fill";
  addedBy?: string | null;
};

// Shows whatever is really playing, including songs from the fill playlist.
export default function NowPlaying({ roomCode, votes }: { roomCode: string; votes?: VotesApi }) {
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

  if (!np) return null;

  if (!np.track) {
    const msg =
      np.status === "off"
        ? "The jukebox is switched off right now. Songs can't be added until the host turns it on."
        : np.status === "no-token"
        ? "The host needs to log in again to start the music."
        : np.status === "no-device"
          ? "Waiting for the speaker. Open Spotify on the speaker device."
          : "Nothing playing right now.";
    return <p className="bg-zinc-900 rounded-xl p-3 mb-5 text-sm text-zinc-500">{msg}</p>;
  }

  return (
    <div className="flex items-center gap-3 bg-zinc-900 rounded-xl p-3 mb-5">
      {np.track.image
        ? <img src={np.track.image} alt="" className="w-12 h-12 rounded-md shrink-0 object-cover shadow-md" />
        : <div className="w-12 h-12 rounded-md bg-zinc-800 shrink-0" />}
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-1.5 mb-0.5">
          <div className={`w-1.5 h-1.5 rounded-full shrink-0 ${np.isPlaying ? "bg-green-500 animate-pulse" : "bg-zinc-500"}`} />
          <span className="text-[10px] text-green-500 font-semibold tracking-widest uppercase">
            {np.isPlaying ? "Now Playing" : "Paused"}
          </span>
        </div>
        <p className="text-sm font-semibold truncate">{np.track.name}</p>
        <p className="text-xs text-zinc-500 truncate">
          {np.track.artists} · {np.source === "queue" ? `picked by ${np.addedBy ?? "someone"}` : "fill playlist"}
        </p>
      </div>
      {votes && (
        <VoteButtons tally={votes.data.current ?? undefined} onVote={(v) => votes.vote({ current: true }, v)} />
      )}
    </div>
  );
}
