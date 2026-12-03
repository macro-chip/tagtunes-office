"use client";

import { QueueItem } from "@/types/queue";

type Props = {
  // Already in play order (see arrangeQueue); played songs are ignored here.
  queue: QueueItem[];
  rowAction?: (item: QueueItem, index: number) => React.ReactNode;
};

export default function QueueList({ queue, rowAction }: Props) {
  const upNext = queue.filter((item) => !item.played);

  return (
    <div className="flex flex-col">
      <p className="text-xs text-zinc-600 uppercase tracking-widest mb-3">Up next</p>
      <div className="overflow-y-auto max-h-[60vh]">
        {upNext.length === 0 ? (
          <p className="text-zinc-400 italic text-sm">Nothing queued. Add a song, or the fill playlist plays.</p>
        ) : (
          upNext.map((item, i) => (
            <div key={item.id} className="flex items-center gap-3 py-2.5 border-b border-zinc-800 last:border-0">
              <span className="text-xs text-zinc-600 w-4 text-center shrink-0">{i + 1}</span>
              {item.album_image
                ? <img src={item.album_image} alt="" className="w-9 h-9 rounded-md shrink-0 object-cover" />
                : <div className="w-9 h-9 rounded-md bg-zinc-800 shrink-0" />
              }
              <div className="flex-1 min-w-0">
                <p className="text-sm font-medium truncate">{item.track_name}</p>
                <p className="text-xs text-zinc-500 truncate">{item.artist} · {item.added_by}</p>
              </div>
              {rowAction?.(item, i)}
            </div>
          ))
        )}
      </div>
    </div>
  );
}
