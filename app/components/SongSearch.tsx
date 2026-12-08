"use client";

import { useEffect, useRef, useState } from "react";
import Art from "@/app/components/ui/Art";
import Banner from "@/app/components/ui/Banner";
import Quota from "@/app/components/ui/Quota";
import ExplicitTag from "@/app/components/ui/ExplicitTag";
import type { QueueItem } from "@/types/queue";

export type SearchTrack = {
  id: string;
  name: string;
  artists: Array<{ name: string }>;
  uri: string;
  album: { images: Array<{ url: string }> };
  explicit?: boolean;
};

type Props = {
  roomId: string;
  // Waiting songs, so results can say "In queue".
  queue?: QueueItem[];
  // How many of your songs are waiting, and your limit.
  used?: number;
  limit?: number;
  // Phones dock the field at the bottom (results stack above it); wider screens put it on top.
  autoFocus?: boolean;
};

const Search = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#a1a1aa" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true">
    <circle cx="11" cy="11" r="7" />
    <path d="m20 20-3.5-3.5" />
  </svg>
);

export default function SongSearch({ roomId, queue = [], used, limit, autoFocus }: Props) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<SearchTrack[]>([]);
  const [searching, setSearching] = useState(false);
  const [searched, setSearched] = useState(false);
  const [addingId, setAddingId] = useState<string | null>(null);
  const [added, setAdded] = useState<Set<string>>(new Set());
  // The one result whose Spotify player is open. It plays in this person's own browser, never on the office speaker.
  const [previewId, setPreviewId] = useState<string | null>(null);
  const [error, setError] = useState<{ title: string; text: string } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const abort = useRef<AbortController | null>(null);

  const waiting = new Set(queue.filter((q) => !q.played).map((q) => q.track_uri));
  const full = used !== undefined && limit !== undefined && used >= limit;

  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); abort.current?.abort(); }, []);

  function onType(value: string) {
    setQuery(value);
    setError(null);
    if (timer.current) clearTimeout(timer.current);
    abort.current?.abort();
    if (!value.trim()) {
      setResults([]);
      setSearching(false);
      setSearched(false);
      return;
    }
    setSearching(true);
    timer.current = setTimeout(async () => {
      const ctl = new AbortController();
      abort.current = ctl;
      try {
        const res = await fetch(`/api/search?q=${encodeURIComponent(value)}&room_id=${roomId}`, { signal: ctl.signal });
        if (res.ok) setResults(await res.json());
        else if (res.status === 401) setError({ title: "Please sign in again", text: "Your session has expired. Refresh the page and sign in with Slack." });
        else setError({ title: "Search isn't working", text: "Spotify didn't answer. Try again in a moment." });
        setSearched(true);
        setSearching(false);
      } catch {
        /* aborted by a newer keystroke */
      }
    }, 300);
  }

  async function add(track: SearchTrack) {
    setAddingId(track.id);
    setError(null);
    const res = await fetch("/api/queue", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        room_id: roomId,
        track_uri: track.uri,
        track_name: track.name,
        artist: track.artists.map((a) => a.name).join(", "),
        album_image: track.album.images[0]?.url ?? null,
      }),
    });
    if (res.ok) {
      setAdded((s) => new Set(s).add(track.uri));
    } else {
      const body = await res.json().catch(() => null);
      const text: string = body?.error ?? "Couldn't add that song. Try again.";
      const title = /already in the queue/i.test(text)
        ? "That song is already in the queue"
        : /already have/i.test(text)
          ? "You've hit your limit"
          : /timeout|blocked/i.test(text)
            ? "You can't queue right now"
            : /sign in/i.test(text)
              ? "Please sign in"
              : "Couldn't add that song";
      setError({ title, text });
    }
    setAddingId(null);
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col-reverse gap-3 md:flex-col">
      {/* field (bottom on phones, top on wider screens) */}
      <div className="flex flex-col gap-2 px-4 pt-2 md:px-0 md:pt-0">
        {error && <Banner tone="warn" title={error.title}>{error.text}</Banner>}
        {used !== undefined && limit !== undefined && <Quota used={used} limit={limit} />}
        <div className="flex h-14 items-center gap-2.5 rounded-2xl border-2 border-accent-fg bg-raised pl-4 pr-1.5 md:h-[52px] md:rounded-[14px] md:bg-bg">
          <Search />
          <input
            type="search"
            value={query}
            onChange={(e) => onType(e.target.value)}
            placeholder="Song or artist"
            aria-label="Search for a song"
            autoFocus={autoFocus}
            enterKeyHint="search"
            className="min-w-0 flex-1 bg-transparent text-[17px] outline-none placeholder:text-zinc-500 md:text-base [&::-webkit-search-cancel-button]:hidden"
          />
          {query && (
            <button onClick={() => onType("")} aria-label="Clear search" className="flex h-11 w-11 items-center justify-center text-lg text-zinc-400">
              ×
            </button>
          )}
        </div>
      </div>

      {/* results (above the field on phones) */}
      <div className="flex min-h-0 flex-1 flex-col justify-end overflow-y-auto px-4 md:justify-start md:px-0">
        {searching && <p className="py-4 text-center text-sm text-zinc-500">Searching…</p>}
        {!searching && !searched && !query && (
          <div className="flex flex-col items-center gap-2 px-3 py-10 text-center text-sm leading-relaxed text-zinc-400">
            <Search />
            <span>Search for a song or artist, then tap Add.</span>
          </div>
        )}
        {!searching && searched && results.length === 0 && !error && (
          <p className="py-8 text-center text-sm text-zinc-400">No songs found for &ldquo;{query}&rdquo;. Try the title and the artist.</p>
        )}
        <ul>
          {results.map((t) => {
            const isAdded = added.has(t.uri);
            const isQueued = !isAdded && waiting.has(t.uri);
            return (
              <li key={t.id} className="grid grid-cols-[52px_minmax(0,1fr)_auto] items-center gap-3 border-t border-white/[0.06] py-2 first:border-t-0 md:grid-cols-[48px_minmax(0,1fr)_auto]">
                <Art src={t.album.images[0]?.url} seed={t.name} className="h-[52px] w-[52px] rounded-[10px] md:h-12 md:w-12 md:rounded-lg" />
                <div className="flex min-w-0 flex-col gap-0.5">
                  <span className="flex items-center gap-1.5 text-[15px] font-medium">
                    <span className="truncate">{t.name}</span>
                    {t.explicit && <ExplicitTag />}
                  </span>
                  <span className="truncate text-[13px] text-zinc-400">{t.artists.map((a) => a.name).join(", ")}</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    onClick={() => setPreviewId(previewId === t.id ? null : t.id)}
                    aria-pressed={previewId === t.id}
                    aria-label={previewId === t.id ? `Close preview of ${t.name}` : `Preview ${t.name}`}
                    title="Listen on your own device first. The office speaker isn't affected."
                    className={`flex h-11 w-11 items-center justify-center rounded-xl border text-sm transition ${previewId === t.id ? "border-accent-fg bg-accent-fg/15 text-accent-fg" : "border-line text-zinc-300 hover:bg-raised"}`}
                  >
                    {previewId === t.id ? "✕" : "▶"}
                  </button>
                  {isAdded ? (
                    <span className="flex h-11 items-center gap-1.5 rounded-xl bg-accent px-3.5 text-sm font-semibold text-[#052e16]">✓ Added</span>
                  ) : isQueued ? (
                    <span className="flex h-11 items-center rounded-xl border border-line px-3 text-[13px] text-zinc-400">In queue</span>
                  ) : (
                    <button
                      onClick={() => add(t)}
                      disabled={addingId === t.id || full}
                      title={full ? `You already have ${limit} songs waiting` : undefined}
                      className="flex h-11 items-center gap-1.5 rounded-xl border border-accent-fg/40 px-3.5 text-sm font-semibold text-accent-fg transition hover:bg-accent-fg/10 disabled:opacity-40"
                    >
                      {addingId === t.id ? "Adding…" : "+ Add"}
                    </button>
                  )}
                </div>
                {previewId === t.id && (
                  <div className="col-span-full pb-1">
                    <iframe
                      title={`Preview of ${t.name}`}
                      src={`https://open.spotify.com/embed/track/${t.id}?theme=0`}
                      width="100%"
                      height="80"
                      allow="autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture"
                      loading="lazy"
                      className="rounded-xl border-0"
                    />
                    <p className="px-1 pt-1 text-xs text-zinc-500">Plays on your own device only, not the office speaker.</p>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}
