"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

type Props = { roomCode: string };

export default function HostSettings({ roomCode }: Props) {
  const [playlist, setPlaylist] = useState("");
  const [maxPerUser, setMaxPerUser] = useState(10);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ text: string; ok: boolean } | null>(null);

  useEffect(() => {
    if (!roomCode) return;
    fetch(`/api/rooms?code=${roomCode}`)
      .then((r) => r.json())
      .then((room) => {
        if (room.fallback_playlist_id) setPlaylist(`spotify:playlist:${room.fallback_playlist_id}`);
        if (room.max_per_user) setMaxPerUser(room.max_per_user);
      });
  }, [roomCode]);

  async function save() {
    setSaving(true);
    setMessage(null);
    const res = await fetch("/api/rooms", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ fallback_playlist_id: playlist, max_per_user: maxPerUser }),
    });
    const body = await res.json().catch(() => null);
    if (res.ok) {
      setPlaylist(body.fallback_playlist_id ? `spotify:playlist:${body.fallback_playlist_id}` : "");
      setMessage({ text: "Saved", ok: true });
    } else {
      setMessage({ text: body?.error ?? "Couldn't save", ok: false });
    }
    setSaving(false);
  }

  return (
    <div className="bg-zinc-900 rounded-2xl p-4 flex flex-col gap-5">
      <div>
        <label className="block text-sm font-medium mb-1">Fill playlist</label>
        <p className="text-xs text-zinc-500 mb-2">
          Plays (shuffled) whenever the queue is empty. Paste a Spotify playlist link. Leave blank for silence.
        </p>
        <input
          value={playlist}
          onChange={(e) => setPlaylist(e.target.value)}
          placeholder="https://open.spotify.com/playlist/..."
          className="w-full bg-black border border-zinc-700 rounded-full px-4 py-2 text-sm outline-none focus:border-green-500"
        />
      </div>

      <div>
        <label className="block text-sm font-medium mb-1">Songs per person</label>
        <p className="text-xs text-zinc-500 mb-2">
          How many songs one person can have waiting in the queue at once. You&apos;re not limited. Songs from different people take turns, so nobody plays back to back.
        </p>
        <input
          type="number"
          min={1}
          max={20}
          value={maxPerUser}
          onChange={(e) => setMaxPerUser(Number(e.target.value))}
          className="w-24 bg-black border border-zinc-700 rounded-full px-4 py-2 text-sm outline-none focus:border-green-500"
        />
      </div>

      <div className="flex items-center gap-3">
        <button
          onClick={save}
          disabled={saving}
          className="bg-green-500 hover:bg-green-400 disabled:opacity-50 transition text-black font-bold rounded-full px-6 py-2 text-sm"
        >
          {saving ? "Saving…" : "Save"}
        </button>
        {message && (
          <span className={`text-sm ${message.ok ? "text-green-500" : "text-red-400"}`}>{message.text}</span>
        )}
      </div>
      <Link href="/report" className="text-sm text-zinc-400 underline hover:text-white">
        Play history report (who queued what, CSV for HR)
      </Link>
    </div>
  );
}
