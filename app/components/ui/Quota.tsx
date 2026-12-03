// "3 of 10 queued" with a segmented bar.
export default function Quota({ used, limit, compact = false }: { used: number; limit: number; compact?: boolean }) {
  const segs = Math.min(limit, 20);
  return (
    <div className="flex items-center gap-2.5" aria-label={`${used} of ${limit} songs queued`}>
      {!compact && (
        <div className="grid h-1.5 flex-1 gap-0.5 overflow-hidden rounded-full bg-[#27272a]" style={{ gridTemplateColumns: `repeat(${segs}, 1fr)` }}>
          {Array.from({ length: segs }, (_, i) => (
            <span key={i} className={i < used ? "bg-accent-fg" : ""} />
          ))}
        </div>
      )}
      <span className="whitespace-nowrap text-[13px] text-zinc-400">
        <b className="font-semibold text-zinc-50">{used}</b> of {limit} queued
      </span>
    </div>
  );
}
