type Props = { tone?: "warn" | "error" | "ok" | "info"; title?: string; children: React.ReactNode; className?: string };

const tones = {
  warn: { box: "bg-[#2a1f05] border-warn/40", dot: "bg-warn text-[#2a1f05]", title: "text-[#fde68a]", body: "text-[#fcd34d]", mark: "!" },
  error: { box: "bg-[#2a0a0a] border-danger/40", dot: "bg-danger-fg text-[#2a0a0a]", title: "text-red-200", body: "text-red-300", mark: "!" },
  ok: { box: "bg-[#05230f] border-accent-fg/40", dot: "bg-accent text-[#052e16]", title: "text-green-200", body: "text-green-300", mark: "✓" },
  info: { box: "bg-surface border-white/10", dot: "bg-line text-white", title: "text-zinc-100", body: "text-zinc-400", mark: "i" },
};

export default function Banner({ tone = "info", title, children, className = "" }: Props) {
  const t = tones[tone];
  return (
    <div role={tone === "error" || tone === "warn" ? "alert" : "status"} className={`flex gap-2.5 rounded-xl border p-3 text-sm leading-snug ${t.box} ${className}`}>
      <span aria-hidden="true" className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-xs font-bold ${t.dot}`}>
        {t.mark}
      </span>
      <div className="min-w-0">
        {title && <p className={`font-semibold ${t.title}`}>{title}</p>}
        <p className={t.body}>{children}</p>
      </div>
    </div>
  );
}
