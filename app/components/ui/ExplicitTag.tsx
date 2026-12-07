// Spotify marks this song explicit. A heads-up for the office, not a block.
export default function ExplicitTag({ className = "" }: { className?: string }) {
  return (
    <span
      title="Marked explicit on Spotify. Check it suits the office."
      className={`inline-flex h-[18px] shrink-0 items-center rounded bg-amber-400/15 px-1.5 text-[11px] font-bold leading-none text-amber-300 ${className}`}
    >
      E<span className="sr-only"> explicit</span>
    </span>
  );
}
