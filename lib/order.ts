import type { QueueItem } from "@/types/queue";

const who = (i: QueueItem) => i.added_by_id ?? `name:${i.added_by}`;

// Fair play order for the songs still waiting:
// everyone's 1st song, then everyone's 2nd, and so on (earliest-added first within a round),
// and never the same person twice in a row while someone else is waiting.
// "Last played" is the played item with the highest position (played songs are moved to the end
// of the position range when they start, so position order == play order).
export function orderUpcoming(items: QueueItem[]): QueueItem[] {
  const upcoming = items.filter((i) => !i.played).sort((a, b) => a.position - b.position);

  const seen = new Map<string, number>();
  const ranked = upcoming.map((item) => {
    const rank = seen.get(who(item)) ?? 0;
    seen.set(who(item), rank + 1);
    return { item, rank };
  });
  ranked.sort((a, b) => a.rank - b.rank || a.item.position - b.item.position);
  const ordered = ranked.map((r) => r.item);

  const last = items.filter((i) => i.played).sort((a, b) => b.position - a.position)[0];
  if (last && ordered.length > 1 && who(ordered[0]) === who(last)) {
    const idx = ordered.findIndex((i) => who(i) !== who(last));
    if (idx > 0) ordered.unshift(...ordered.splice(idx, 1));
  }
  return ordered;
}

// Played songs (oldest first) followed by the upcoming songs in fair play order.
export function arrangeQueue(items: QueueItem[]): QueueItem[] {
  if (!Array.isArray(items)) return [];
  const played = items.filter((i) => i.played).sort((a, b) => a.position - b.position);
  return [...played, ...orderUpcoming(items)];
}
