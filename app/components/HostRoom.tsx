"use client";

import { useState } from "react";
import Link from "next/link";
import { QueueItem } from "@/types/queue";
import SongSearch from "@/app/components/SongSearch";
import HostSettings from "@/app/components/HostSettings";
import HostPlayer from "@/app/components/HostPlayer";
import HostPeople from "@/app/components/HostPeople";
import Art from "@/app/components/ui/Art";
import { useVotes } from "@/hooks/useVotes";
import { useExplicit } from "@/hooks/useExplicit";
import ExplicitTag from "@/app/components/ui/ExplicitTag";

type Props = {
  roomCode: string | null;
  queue: QueueItem[];
  hostName: string | undefined;
};

type Tab = "queue" | "search" | "people" | "settings";

const title = (code: string | null) => (code ? code.charAt(0) + code.slice(1).toLowerCase() : "…");

const Icons: Record<Tab, React.ReactNode> = {
  search: <><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></>,
  queue: <path d="M4 6h16M4 12h16M4 18h10" />,
  people: <><circle cx="9" cy="8" r="4" /><path d="M2 21c0-4 3-6 7-6s7 2 7 6M16 4a4 4 0 0 1 0 8M22 21c0-3-2-5-4-5.5" /></>,
  settings: <><path d="M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12" /><circle cx="16" cy="6" r="2" /><circle cx="10" cy="12" r="2" /><circle cx="18" cy="18" r="2" /></>,
};

const ReportIcon = (
  <><path d="M5 20V10M12 20V4M19 20v-7" /></>
);

const LABELS: Array<[Tab, string]> = [
  ["queue", "Queue"],
  ["search", "Search"],
  ["people", "People"],
  ["settings", "Settings"],
];

export default function HostRoom({ roomCode, queue, hostName }: Props) {
  const [tab, setTab] = useState<Tab>("queue");
  const [armed, setArmed] = useState(false);
  const votes = useVotes(roomCode, !!roomCode);
  const upNext = queue.filter((q) => !q.played);
  const explicit = useExplicit(upNext.map((q) => q.track_uri));

  async function onResetQueue() {
    if (!armed) {
      setArmed(true);
      setTimeout(() => setArmed(false), 4000);
      return;
    }
    await fetch(`/api/queue?room_id=${roomCode}`, { method: "DELETE" });
    setArmed(false);
  }

  async function onDeleteItem(item: QueueItem) {
    await fetch(`/api/queue?id=${item.id}`, { method: "DELETE" });
  }

  return (
    <div className="mx-auto flex h-dvh w-full max-w-[1440px] flex-col">
      <header className="flex min-h-[60px] shrink-0 items-center gap-3 border-b border-white/[0.08] px-4 md:gap-5 md:px-6">
        <h1 className="font-display text-[22px] font-extrabold tracking-tight">{title(roomCode)}</h1>
        <span className="rounded-md bg-accent-fg px-2 py-1 text-xs font-semibold text-[#052e16]">HOST</span>

        <div role="tablist" aria-label="Host sections" className="ml-4 hidden gap-1 rounded-xl bg-surface p-1 md:flex">
          {LABELS.map(([k, label]) => (
            <button
              key={k}
              role="tab"
              aria-selected={tab === k}
              onClick={() => setTab(k)}
              className={`h-9 rounded-[9px] px-4 text-sm transition ${tab === k ? "bg-[#27272a] font-semibold" : "text-zinc-400 hover:text-zinc-200"}`}
            >
              {label}
            </button>
          ))}
          <Link
            href="/report"
            className="flex h-9 items-center gap-1.5 rounded-[9px] px-4 text-sm text-zinc-400 transition hover:text-zinc-200"
          >
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true">{ReportIcon}</svg>
            Report
          </Link>
        </div>

        <span className="flex-1" />
        {hostName && <span className="hidden text-sm text-zinc-400 sm:inline">{hostName}</span>}
      </header>

      <main className="min-h-0 flex-1 overflow-y-auto">
        {tab === "queue" && (
          <div className="grid grid-cols-[minmax(0,1fr)] lg:h-full lg:grid-cols-[360px_minmax(0,1fr)_400px]">
            <div className="flex flex-col gap-4 p-4 lg:overflow-y-auto lg:border-r lg:border-white/[0.08] lg:p-6">
              <HostPlayer votes={votes} />
            </div>

            <div className="flex min-w-0 flex-col gap-2.5 p-4 pt-0 lg:overflow-y-auto lg:p-6">
              <div className="flex items-center justify-between pb-1.5">
                <h2 className="font-display text-lg font-bold lg:text-[22px]">
                  Up next <span className="text-base font-medium text-zinc-400">{upNext.length}</span>
                </h2>
                {upNext.length > 0 && (
                  <button
                    onClick={onResetQueue}
                    className={`h-11 whitespace-nowrap rounded-[10px] border px-3.5 text-sm font-semibold transition ${
                      armed ? "border-[#dc2626] bg-[#dc2626] text-white" : "border-danger-fg/45 text-danger-fg hover:bg-danger-fg/10"
                    }`}
                  >
                    {armed ? "Tap again to clear all" : "Reset queue"}
                  </button>
                )}
              </div>

              {upNext.length === 0 ? (
                <div className="flex flex-col items-center gap-2 rounded-[20px] border border-dashed border-line p-10 text-center">
                  <span className="font-display text-xl font-bold">Nothing queued</span>
                  <span className="text-[15px] text-zinc-400">The fill playlist is playing.</span>
                </div>
              ) : (
                <ol>
                  {upNext.map((item, i) => {
                    const t = votes.data.items[item.id];
                    return (
                      <li key={item.id} className="grid grid-cols-[18px_48px_minmax(0,1fr)_44px] items-center gap-2.5 sm:grid-cols-[22px_48px_minmax(0,1fr)_auto_44px] sm:gap-3 border-t border-white/[0.06] p-2 lg:gap-3.5">
                        <span className="font-mono text-[13px] text-zinc-400">{i + 1}</span>
                        <Art src={item.album_image} seed={item.track_name} className="h-12 w-12 rounded-lg" />
                        <div className="flex min-w-0 flex-col">
                          <span className="flex items-center gap-1.5 text-[15px] font-medium">
                            <span className="truncate">{item.track_name}</span>
                            {explicit.has(item.track_uri) && <ExplicitTag />}
                          </span>
                          <span className="truncate text-[13px] text-zinc-400">{item.artist} · picked by {item.added_by}</span>
                          <span className="text-[12px] text-zinc-500 sm:hidden">▲ {t?.up ?? 0} ▼ {t?.down ?? 0}</span>
                        </div>
                        <span className="hidden whitespace-nowrap text-[13px] text-zinc-400 sm:inline">▲ {t?.up ?? 0} ▼ {t?.down ?? 0}</span>
                        <button
                          onClick={() => onDeleteItem(item)}
                          aria-label={`Remove ${item.track_name}`}
                          title="Remove from queue"
                          className="flex h-11 w-11 items-center justify-center rounded-[10px] text-zinc-400 transition hover:bg-raised hover:text-danger-fg"
                        >
                          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                            <path d="M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14" />
                          </svg>
                        </button>
                      </li>
                    );
                  })}
                </ol>
              )}
            </div>

            <aside className="hidden border-l border-white/[0.08] bg-[#0d0d10] p-6 lg:block lg:overflow-y-auto">
              <HostPeople compact />
            </aside>
          </div>
        )}

        {tab === "search" && (
          <div className="mx-auto flex h-full w-full max-w-xl flex-col py-4 md:px-4">
            <SongSearch roomId={roomCode ?? ""} queue={queue} />
          </div>
        )}

        {tab === "people" && (
          <div className="mx-auto w-full max-w-xl p-4">
            <HostPeople />
          </div>
        )}

        {tab === "settings" && (
          <div className="p-4">
            <HostSettings roomCode={roomCode ?? ""} />
          </div>
        )}
      </main>

      <nav className="grid shrink-0 grid-cols-5 border-t border-white/[0.08] bg-bg/90 px-2 pt-1.5 backdrop-blur pb-safe md:hidden" aria-label="Host sections">
        {LABELS.map(([k, label]) => (
          <button
            key={k}
            aria-current={tab === k}
            onClick={() => setTab(k)}
            className={`flex h-[52px] flex-col items-center justify-center gap-0.5 text-[11px] ${tab === k ? "font-semibold text-accent-fg" : "text-zinc-400"}`}
          >
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true">
              {Icons[k]}
            </svg>
            {label}
          </button>
        ))}
        <Link href="/report" className="flex h-[52px] flex-col items-center justify-center gap-0.5 text-[11px] text-zinc-400">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true">{ReportIcon}</svg>
          Report
        </Link>
      </nav>
    </div>
  );
}
