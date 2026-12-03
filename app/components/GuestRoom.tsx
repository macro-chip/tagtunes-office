"use client";

import { useState } from "react";
import { signOut, useSession } from "next-auth/react";
import { QueueItem } from "@/types/queue";
import SongSearch from "@/app/components/SongSearch";
import QueueList from "@/app/components/QueueList";
import NowPlaying from "@/app/components/NowPlaying";
import GuestSignIn from "@/app/components/GuestSignIn";
import VoteButtons from "@/app/components/VoteButtons";
import { useVotes } from "@/hooks/useVotes";

type Props = {
  roomCode: string | null;
  queue: QueueItem[];
  hostName: string | undefined;
};

export default function GuestRoom({ roomCode, queue, hostName }: Props) {
  const [activeTab, setActiveTab] = useState<"search" | "queue">("queue");
  const { data: session, status } = useSession();
  // Old work-email sessions (from before Slack-only login) no longer count: they have to sign in with Slack.
  const me =
    session?.user?.userId && (session.user.provider === "slack" || session.user.provider === "spotify")
      ? session.user
      : null;
  const votes = useVotes(roomCode, !!me);

  return (
    <div className="min-h-screen bg-black text-white flex flex-col items-center px-6 py-8">
      <div className="w-full max-w-md flex flex-col flex-1 min-h-0">
        <p className="text-zinc-500 text-sm uppercase tracking-widest mb-1">Room Code</p>
        <h1 className="text-5xl font-bold tracking-tight mb-1">{roomCode}</h1>
        <p className="text-zinc-400 text-sm mb-6">Hosted by {hostName}</p>

        {status === "loading" && <p className="text-zinc-500 text-sm">Loading…</p>}

        {status !== "loading" && !me && <GuestSignIn />}

        {me && (
          <p className="text-sm text-zinc-400 mb-6">
            Signed in as <span className="text-white">{me.name}</span> ·{" "}
            <button onClick={() => signOut({ redirect: false })} className="underline hover:text-white">
              Not you?
            </button>
          </p>
        )}

        {me && (
          <>

        <div className="flex bg-zinc-900 rounded-full p-1 mb-6">
          <button
            onClick={() => setActiveTab("search")}
            className={`flex-1 py-2 rounded-full text-sm font-medium transition ${
              activeTab === "search" ? "bg-zinc-700 text-white" : "text-zinc-500"
            }`}
          >
            Search
          </button>
          <button
            onClick={() => setActiveTab("queue")}
            className={`flex-1 py-2 rounded-full text-sm font-medium transition ${
              activeTab === "queue" ? "bg-zinc-700 text-white" : "text-zinc-500"
            }`}
          >
            Queue
          </button>
        </div>

        {activeTab === "search" && roomCode && <SongSearch roomId={roomCode} />}

        {activeTab === "queue" && (
          <>
          <NowPlaying roomCode={roomCode ?? ""} votes={votes} />
          {votes.message && <p className="text-sm text-red-400 mb-3">{votes.message}</p>}
          <QueueList
            queue={queue}
            rowAction={(item) => (
              <VoteButtons
                tally={votes.data.items[item.id]}
                disabled={item.added_by_id === me.userId}
                onVote={(v) => votes.vote({ queueItemId: item.id }, v)}
              />
            )}
          />
          </>
        )}
          </>
        )}
      </div>
    </div>
  );
}