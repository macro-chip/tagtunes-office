"use client";

import Art from "@/app/components/ui/Art";
import VoteButtons from "@/app/components/VoteButtons";
import type { NowPlayingData } from "@/hooks/useNowPlaying";
import type { VotesApi } from "@/hooks/useVotes";
import type { QueueItem } from "@/types/queue";

type Props = {
  np: NowPlayingData | null;
  votes?: VotesApi;
  queue?: QueueItem[];
  meId?: string;
};

// What's really playing, including songs from the fill playlist.
export default function NowPlaying({ np, votes, queue, meId }: Props) {
  if (!np) {
    return <div className="h-[120px] animate-pulse rounded-[20px] bg-surface" aria-hidden="true" />;
  }

  if (!np.track) {
    const msg =
      np.status === "off"
        ? "The jukebox is switched off right now. Songs can't be added until the host turns it on."
        : np.status === "no-token"
          ? "The host needs to log in again to start the music."
          : np.status === "no-device"
            ? "Waiting for the speaker. Open Spotify on the speaker device."
            : "Nothing playing right now.";
    return (
      <div className="rounded-[20px] border border-white/10 bg-surface p-4 text-sm text-zinc-400" role="status">
        {msg}
      </div>
    );
  }

  const own = !!meId && !!np.itemId && queue?.find((q) => q.id === np.itemId)?.added_by_id === meId;
  const pct = np.durationMs ? Math.min(100, ((np.progressMs ?? 0) / np.durationMs) * 100) : 0;

  return (
    <section aria-label="Now playing" className="overflow-hidden rounded-[20px] border border-white/10 bg-surface">
      <div className="grid grid-cols-[96px_minmax(0,1fr)] gap-3.5 p-3 md:grid-cols-[140px_minmax(0,1fr)] md:gap-[18px] md:p-3.5 lg:grid-cols-[168px_minmax(0,1fr)] lg:gap-6 lg:p-4">
        <Art src={np.track.image} seed={np.track.name} className="h-24 w-24 rounded-xl md:h-[140px] md:w-[140px] md:rounded-[14px] lg:h-[168px] lg:w-[168px] lg:rounded-2xl" />
        <div className="flex min-w-0 flex-col justify-between gap-2">
          <div className="flex min-w-0 flex-col gap-0.5">
            <span className="flex items-center gap-1.5 text-[11px] font-semibold tracking-[0.08em] text-accent-fg">
              {np.isPlaying && <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-accent-fg" aria-hidden="true" />}
              {np.isPlaying ? "NOW PLAYING" : "PAUSED"}
            </span>
            <span className="truncate font-display text-[19px] font-bold leading-tight md:text-[26px] md:font-extrabold lg:text-[34px]">
              {np.track.name}
            </span>
            <span className="truncate text-[13px] text-zinc-400 md:text-sm lg:text-base">
              <span className="text-zinc-300">{np.track.artists}</span> ·{" "}
              {np.source === "queue" ? `picked by ${np.addedBy ?? "someone"}` : "fill playlist"}
            </span>
          </div>
          {votes && <VoteButtons own={own} tally={votes.data.current ?? undefined} onVote={(v) => votes.vote({ current: true }, v)} size="md" />}
        </div>
      </div>
      <div className="h-[3px] bg-[#27272a]" role="progressbar" aria-label="Song progress" aria-valuenow={Math.round(pct)} aria-valuemin={0} aria-valuemax={100}>
        <div className="h-[3px] bg-accent-fg transition-[width] duration-[5000ms] ease-linear" style={{ width: `${pct}%` }} />
      </div>
    </section>
  );
}
