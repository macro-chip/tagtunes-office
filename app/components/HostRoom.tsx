"use client";

import { useState } from "react";
import { QueueItem } from "@/types/queue";
import SongSearch from "@/app/components/SongSearch";
import QueueList from "@/app/components/QueueList";
import HostSettings from "@/app/components/HostSettings";
import HostPlayer from "@/app/components/HostPlayer";
import HostPeople from "@/app/components/HostPeople";
import NowPlaying from "@/app/components/NowPlaying";
import VoteButtons from "@/app/components/VoteButtons";
import { useVotes } from "@/hooks/useVotes";

type Props = {
  roomCode: string | null;
  queue: QueueItem[];
  hostName: string | undefined;
};

export default function HostRoom({ roomCode, queue, hostName }: Props) {
  const [activeTab, setActiveTab] = useState<"queue" | "search" | "people" | "settings">("queue");
  const [confirmReset, setConfirmReset] = useState(false);
  const votes = useVotes(roomCode, !!roomCode);

  async function onResetQueue() {
    if (!confirmReset) {
      setConfirmReset(true);
      setTimeout(() => setConfirmReset(false), 5000);
      return;
    }
    await fetch(`/api/queue?room_id=${roomCode}`, { method: "DELETE" });
    setConfirmReset(false);
  }

  async function onDeleteItem(item: QueueItem) {
    await fetch(`/api/queue?id=${item.id}`, { method: "DELETE" });
  }

  const tab = (name: typeof activeTab, label: string) => (
    <button
      onClick={() => setActiveTab(name)}
      className={`flex-1 py-2 rounded-full text-sm font-medium transition ${
        activeTab === name ? "bg-zinc-700 text-white" : "text-zinc-500"
      }`}
    >
      {label}
    </button>
  );

  return (
    <div className="min-h-screen bg-black text-white flex flex-col items-center px-6 py-8">
      <div className="w-full max-w-md flex flex-col flex-1 min-h-0">
        <p className="text-zinc-500 text-sm uppercase tracking-widest mb-1">Room code</p>
        <h1 className="text-5xl font-bold tracking-tight mb-2">{roomCode ?? "..."}</h1>
        <p className="text-zinc-400 mb-6">Welcome, {hostName} · Share this code with your guests</p>

        <div className="flex bg-zinc-900 rounded-full p-1 mb-6">
          {tab("search", "Search")}
          {tab("queue", "Queue")}
          {tab("people", "People")}
          {tab("settings", "Settings")}
        </div>

        {activeTab === "people" && <HostPeople />}

        {activeTab === "settings" && <HostSettings roomCode={roomCode ?? ""} />}

        {activeTab === "search" && <SongSearch roomId={roomCode ?? ""} />}

        {activeTab === "queue" && (
          <div>
            <NowPlaying roomCode={roomCode ?? ""} votes={votes} />

            <div className="bg-zinc-900 rounded-2xl p-4 mb-4">
              <QueueList
                queue={queue}
                rowAction={(item) => (
                  <div className="flex gap-x-4">
                    <VoteButtons tally={votes.data.items[item.id]} onVote={(v) => votes.vote({ queueItemId: item.id }, v)} />
                    <button
                      className="flex items-center gap-1 text-xs border border-zinc-700 hover:border-red-500 hover:text-red-500 transition rounded-full px-3 py-1.5"
                      onClick={() => onDeleteItem(item)}
                    >
                      🗑 Delete
                    </button>
                  </div>
                )}
              />
            </div>

            <div className="flex justify-end mb-3">
              <button
                onClick={onResetQueue}
                className={`text-xs border rounded-full px-3 py-1.5 transition ${
                  confirmReset
                    ? "border-red-500 text-red-500 bg-red-500/10"
                    : "border-zinc-700 text-zinc-400 hover:border-red-500 hover:text-red-500"
                }`}
              >
                {confirmReset ? "Tap again to clear everything" : "Reset queue"}
              </button>
            </div>

            <HostPlayer />
          </div>
        )}
      </div>
    </div>
  );
}
