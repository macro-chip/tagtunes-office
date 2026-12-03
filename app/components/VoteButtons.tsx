"use client";

import type { Tally } from "@/hooks/useVotes";

type Props = {
  tally?: Tally;
  onVote: (v: 1 | -1) => void;
  disabled?: boolean;
  // Your own pick: counts are shown, voting isn't possible.
  own?: boolean;
  size?: "sm" | "md" | "lg";
};

const Up = ({ filled }: { filled: boolean }) => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill={filled ? "currentColor" : "none"} stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M7 10v12" />
    <path d="M15 5.88 14 10h5.83a2 2 0 0 1 1.92 2.56l-2.33 8A2 2 0 0 1 17.5 22H4a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2h2.76a2 2 0 0 0 1.79-1.11L12 2a3.13 3.13 0 0 1 3 3.88Z" />
  </svg>
);
const Down = ({ filled }: { filled: boolean }) => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill={filled ? "currentColor" : "none"} stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M17 14V2" />
    <path d="M9 18.12 10 14H4.17a2 2 0 0 1-1.92-2.56l2.33-8A2 2 0 0 1 6.5 2H20a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-2.76a2 2 0 0 0-1.79 1.11L12 22a3.13 3.13 0 0 1-3-3.88Z" />
  </svg>
);

// One split pill: thumbs up | thumbs down. State is shown by a filled icon, a bold count and aria-pressed, not colour alone.
export default function VoteButtons({ tally, onVote, disabled, own, size = "md" }: Props) {
  const t = tally ?? { up: 0, down: 0, mine: 0 };

  if (own) {
    return (
      <div
        title="You can't vote on your own pick"
        className="flex h-11 shrink-0 items-center gap-2 rounded-full border border-dashed border-line px-3 text-[13px] text-zinc-400"
      >
        <span>▲ {t.up}</span>
        <span>▼ {t.down}</span>
      </div>
    );
  }

  const h = size === "lg" ? "h-12 text-[15px]" : size === "sm" ? "h-10 text-[13px]" : "h-11 text-[13px]";
  const pad = size === "lg" ? "px-4" : "px-3";
  const btn = `${h} ${pad} flex items-center gap-1.5 transition disabled:opacity-40`;

  return (
    <div className="flex shrink-0 items-center overflow-hidden rounded-full border border-line">
      <button
        disabled={disabled}
        aria-pressed={t.mine === 1}
        aria-label={`Thumbs up, ${t.up}`}
        onClick={() => onVote(1)}
        className={`${btn} ${t.mine === 1 ? "bg-accent-fg/15 text-accent-fg" : "text-zinc-400 hover:text-accent-fg"}`}
      >
        <Up filled={t.mine === 1} />
        <span className={t.mine === 1 ? "font-bold" : "font-medium"}>{t.up}</span>
      </button>
      <span className="h-5 w-px bg-line" aria-hidden="true" />
      <button
        disabled={disabled}
        aria-pressed={t.mine === -1}
        aria-label={`Thumbs down, ${t.down}`}
        onClick={() => onVote(-1)}
        className={`${btn} ${t.mine === -1 ? "bg-danger-fg/15 text-danger-fg" : "text-zinc-400 hover:text-danger-fg"}`}
      >
        <Down filled={t.mine === -1} />
        <span className={t.mine === -1 ? "font-bold" : "font-medium"}>{t.down}</span>
      </button>
    </div>
  );
}
