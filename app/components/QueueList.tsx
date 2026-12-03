"use client";

import { QueueItem } from "@/types/queue";
import Art from "@/app/components/ui/Art";

type Props = {
  // Already in play order (see arrangeQueue); played songs are ignored here.
  queue: QueueItem[];
  rowAction?: (item: QueueItem, index: number) => React.ReactNode;
  // Used to say "you picked this" on your own songs.
  meId?: string;
};

export default function QueueList({ queue, rowAction, meId }: Props) {
  const upNext = queue.filter((item) => !item.played);

  return (
    <div className="flex flex-col">
      <div className="flex items-baseline justify-between px-1 pb-2">
        <h2 className="text-[13px] font-semibold tracking-[0.08em] text-zinc-400">UP NEXT · {upNext.length}</h2>
      </div>
      {upNext.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-line px-3 py-8 text-center text-[15px] text-zinc-400">
          Nothing queued, the fill playlist is playing.
        </p>
      ) : (
        <ol>
          {upNext.map((item, i) => (
            <li
              key={item.id}
              className="grid grid-cols-[52px_minmax(0,1fr)_auto] items-center gap-3 border-t border-white/[0.06] px-1 py-2"
            >
              <div className="relative">
                <Art src={item.album_image} seed={item.track_name} className="h-[52px] w-[52px] rounded-[10px]" />
                <span className="absolute -left-1.5 -top-1.5 flex h-[22px] w-[22px] items-center justify-center rounded-full border border-line bg-bg font-mono text-[11px]">
                  {i + 1}
                </span>
              </div>
              <div className="flex min-w-0 flex-col gap-px">
                <span className="truncate text-[15px] font-medium">{item.track_name}</span>
                <span className="truncate text-[13px] text-zinc-400">{item.artist}</span>
                <span className="truncate text-xs text-zinc-500">
                  {meId && item.added_by_id === meId ? "you picked this" : `picked by ${item.added_by}`}
                </span>
              </div>
              {rowAction?.(item, i)}
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
