"use client";

import { useCallback, useEffect, useState } from "react";

export type Tally = { up: number; down: number; mine: 0 | 1 | -1 };
type Data = { items: Record<string, Tally>; current: (Tally & { itemId: string | null }) | null };
export type VotesApi = ReturnType<typeof useVotes>;

// Thumbs up/down state for one room. Votes live on the server; this just polls and sends.
export function useVotes(roomCode: string | null, enabled: boolean) {
  const [data, setData] = useState<Data>({ items: {}, current: null });
  const [message, setMessage] = useState("");

  const load = useCallback(async () => {
    if (!roomCode) return;
    const res = await fetch(`/api/votes?room=${roomCode}`).catch(() => null);
    if (res?.ok) setData(await res.json());
  }, [roomCode]);

  useEffect(() => {
    if (!enabled) return;
    const first = setTimeout(load, 0);
    const timer = setInterval(load, 5000);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
    };
  }, [enabled, load]);

  const vote = useCallback(
    async (target: { queueItemId?: string; current?: boolean }, v: 1 | -1) => {
      const res = await fetch("/api/votes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ room: roomCode, vote: v, queue_item_id: target.queueItemId, current: target.current }),
      });
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        setMessage(d.error ?? "Couldn't save your vote.");
        setTimeout(() => setMessage(""), 4000);
      }
      await load();
    },
    [roomCode, load]
  );

  return { data, message, vote };
}
