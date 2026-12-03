"use client";

import type { Tally } from "@/hooks/useVotes";

type Props = { tally?: Tally; onVote: (v: 1 | -1) => void; disabled?: boolean };

export default function VoteButtons({ tally, onVote, disabled }: Props) {
  const t = tally ?? { up: 0, down: 0, mine: 0 };
  const base = "flex items-center gap-1 text-xs border rounded-full px-2.5 py-1.5 transition disabled:opacity-40";
  return (
    <div className="flex gap-1.5 shrink-0">
      <button
        disabled={disabled}
        onClick={() => onVote(1)}
        aria-label="Thumbs up"
        className={`${base} ${t.mine === 1 ? "border-green-500 text-green-500 bg-green-500/10" : "border-zinc-700 hover:border-green-500 hover:text-green-500"}`}
      >
        👍 {t.up}
      </button>
      <button
        disabled={disabled}
        onClick={() => onVote(-1)}
        aria-label="Thumbs down"
        className={`${base} ${t.mine === -1 ? "border-red-500 text-red-500 bg-red-500/10" : "border-zinc-700 hover:border-red-500 hover:text-red-500"}`}
      >
        👎 {t.down}
      </button>
    </div>
  );
}
