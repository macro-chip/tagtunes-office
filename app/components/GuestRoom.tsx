"use client";

import { useEffect, useState } from "react";
import { signOut, useSession } from "next-auth/react";
import { QueueItem } from "@/types/queue";
import SongSearch from "@/app/components/SongSearch";
import QueueList from "@/app/components/QueueList";
import NowPlaying from "@/app/components/NowPlaying";
import GuestSignIn from "@/app/components/GuestSignIn";
import VoteButtons from "@/app/components/VoteButtons";
import Art from "@/app/components/ui/Art";
import Banner from "@/app/components/ui/Banner";
import { useVotes } from "@/hooks/useVotes";
import { useNowPlaying } from "@/hooks/useNowPlaying";

type Props = {
  roomCode: string | null;
  queue: QueueItem[];
};

const title = (code: string | null) => (code ? code.charAt(0) + code.slice(1).toLowerCase() : "");

// The staff room: phone = Queue / Add a song tabs, tablet and desktop = queue beside the search panel.
export default function GuestRoom({ roomCode, queue }: Props) {
  const [tab, setTab] = useState<"queue" | "search">("queue");
  const [limit, setLimit] = useState<number | undefined>();
  const [gone, setGone] = useState<string[]>([]);
  const [removeError, setRemoveError] = useState<string | null>(null);
  const { data: session, status } = useSession();
  // Old work-email sessions (from before Slack-only login) no longer count: they have to sign in with Slack.
  const me =
    session?.user?.userId && (session.user.provider === "slack" || session.user.provider === "spotify")
      ? session.user
      : null;
  const votes = useVotes(roomCode, !!me);
  const np = useNowPlaying(me ? roomCode : null);

  useEffect(() => {
    if (!me || !roomCode) return;
    fetch(`/api/me?room=${roomCode}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => d && setLimit(d.limit))
      .catch(() => {});
  }, [me, roomCode]);

  async function removeSong(id: string) {
    setRemoveError(null);
    setGone((g) => [...g, id]);
    const res = await fetch(`/api/queue?id=${id}`, { method: "DELETE" });
    if (!res.ok) {
      setGone((g) => g.filter((x) => x !== id));
      const body = await res.json().catch(() => null);
      setRemoveError(body?.error ?? "Couldn't remove the song. Try again.");
    }
  }

  const visible = queue.filter((q) => !gone.includes(q.id));
  const used = me ? visible.filter((q) => !q.played && q.added_by_id === me.userId).length : 0;

  return (
    <div className="mx-auto flex h-dvh w-full max-w-[1280px] flex-col">
      <header className="flex items-end justify-between gap-3 px-5 pb-2 pt-4 md:px-7 md:pt-7">
        <div className="min-w-0">
          <h1 className="font-display text-[30px] font-extrabold leading-none tracking-tight md:text-4xl lg:text-[40px]">{title(roomCode)}</h1>
          <p className="mt-1 text-[13px] text-zinc-400 md:text-sm">Office Jukebox</p>
        </div>
        {me && (
          <p className="flex min-h-11 items-center gap-1.5 text-sm text-zinc-400">
            <span className="max-w-[40vw] truncate">{me.name}</span> ·
            <button onClick={() => signOut({ redirect: false })} className="text-accent-fg hover:underline">
              Not you?
            </button>
          </p>
        )}
      </header>

      {status === "loading" && <p className="px-5 text-sm text-zinc-500">Loading…</p>}

      {status !== "loading" && !me && (
        <div className="flex flex-1 items-end px-4 pb-10 md:items-center md:pb-0">
          <GuestSignIn />
        </div>
      )}

      {me && (
        <>
          <main className="grid min-h-0 flex-1 md:grid-cols-[minmax(0,1fr)_300px] md:gap-5 md:px-7 md:pb-7 lg:grid-cols-[minmax(0,1fr)_440px] lg:gap-6">
            {/* queue column */}
            <section className={`${tab === "queue" ? "flex" : "hidden"} min-h-0 flex-col gap-5 overflow-y-auto px-4 pb-4 md:flex md:px-0`}>
              <NowPlaying np={np} votes={votes} queue={visible} meId={me.userId} />
              {votes.message && <Banner tone="warn" title="Vote not saved">{votes.message}</Banner>}
              {removeError && <Banner tone="warn" title="Couldn't take that back">{removeError}</Banner>}
              <QueueList
                queue={visible}
                meId={me.userId}
                rowAction={(item) => {
                  const own = item.added_by_id === me.userId;
                  return (
                    <div className="flex items-center gap-1.5">
                      {own && (
                        <button
                          onClick={() => removeSong(item.id)}
                          aria-label={`Take back ${item.track_name}`}
                          title="Take back this song"
                          className="flex h-11 w-11 items-center justify-center rounded-[10px] text-zinc-400 transition hover:bg-raised hover:text-danger-fg"
                        >
                          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                            <path d="M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14" />
                          </svg>
                        </button>
                      )}
                      <VoteButtons own={own} tally={votes.data.items[item.id]} onVote={(v) => votes.vote({ queueItemId: item.id }, v)} />
                    </div>
                  );
                }}
              />
            </section>

            {/* add-a-song column */}
            <section
              className={`${tab === "search" ? "flex" : "hidden"} min-h-0 flex-col gap-3 md:flex md:rounded-3xl md:border md:border-white/10 md:bg-surface md:p-[18px] lg:p-7`}
            >
              <h2 className="hidden font-display text-xl font-bold md:block lg:text-2xl">Add a song</h2>

              {/* phones: Now Playing shrinks to a mini bar above the results */}
              {np?.track && (
                <div className="relative mx-4 grid grid-cols-[40px_minmax(0,1fr)_auto] items-center gap-2.5 overflow-hidden rounded-2xl border border-white/10 bg-surface p-2 md:hidden">
                  <Art src={np.track.image} seed={np.track.name} className="h-10 w-10 rounded-lg" />
                  <div className="flex min-w-0 flex-col">
                    <span className="truncate text-sm font-medium">{np.track.name}</span>
                    <span className="truncate text-xs text-zinc-400">
                      {np.track.artists} · {np.source === "queue" ? np.addedBy : "fill playlist"}
                    </span>
                  </div>
                  <span className="pr-1.5 text-xs text-zinc-400">
                    ▲ {votes.data.current?.up ?? 0} ▼ {votes.data.current?.down ?? 0}
                  </span>
                  <div className="absolute bottom-0 left-0 h-0.5 bg-accent-fg" style={{ width: `${np.durationMs ? ((np.progressMs ?? 0) / np.durationMs) * 100 : 0}%` }} />
                </div>
              )}

              {roomCode && <SongSearch roomId={roomCode} queue={visible} used={used} limit={limit} autoFocus={tab === "search"} />}
            </section>
          </main>

          {/* phone bottom bar */}
          <nav className="grid grid-cols-2 gap-2 border-t border-white/[0.08] bg-bg/90 px-4 pt-2 backdrop-blur pb-safe md:hidden" aria-label="Sections">
            <button
              onClick={() => setTab("queue")}
              aria-current={tab === "queue"}
              className={`flex h-[52px] items-center justify-center gap-2 rounded-[14px] text-[15px] transition ${
                tab === "queue" ? "bg-raised font-semibold text-zinc-50" : "font-medium text-zinc-300"
              }`}
            >
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke={tab === "queue" ? "#4ade80" : "currentColor"} strokeWidth="2.2" strokeLinecap="round" aria-hidden="true">
                <path d="M4 6h16M4 12h16M4 18h10" />
              </svg>
              Queue
            </button>
            <button
              onClick={() => setTab("search")}
              aria-current={tab === "search"}
              className={`flex h-[52px] items-center justify-center gap-2 rounded-[14px] text-[15px] font-semibold transition ${
                tab === "search" ? "bg-accent text-[#052e16]" : "bg-accent/90 text-[#052e16]"
              }`}
            >
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true">
                <path d="M5 12h14M12 5v14" />
              </svg>
              Add a song
            </button>
          </nav>
        </>
      )}
    </div>
  );
}
