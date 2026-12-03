"use client";

import { useState } from "react";

type Props = {
  onJoinAction: (code: string) => void;
};

// The room-code card on the landing page. Staff sign in with Slack after they get into the room.
export default function GuestJoin({ onJoinAction }: Props) {
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function join() {
    setBusy(true);
    setError("");
    const res = await fetch(`/api/rooms?code=${encodeURIComponent(code)}`).catch(() => null);
    setBusy(false);
    if (res?.ok) onJoinAction(code);
    else setError("We couldn't find that room. Check the code and try again.");
  }

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (code.length >= 4 && !busy) join();
      }}
      className="flex flex-col gap-3.5 rounded-[20px] border border-white/10 bg-surface p-5"
    >
      <h2 className="font-display text-xl font-bold">Join the room</h2>
      <label className="flex flex-col gap-1.5">
        <span className="text-[13px] text-zinc-400">Room code</span>
        <input
          value={code}
          onChange={(e) => setCode(e.target.value.toUpperCase().trim())}
          autoCapitalize="characters"
          autoComplete="off"
          spellCheck={false}
          aria-invalid={!!error}
          className="h-14 rounded-[14px] border-2 border-line bg-bg px-4 font-mono text-xl tracking-[0.12em] outline-none focus:border-accent-fg"
        />
      </label>
      {error && <p role="alert" className="text-sm text-danger-fg">{error}</p>}
      <button
        type="submit"
        disabled={code.length < 4 || busy}
        className="h-[52px] rounded-[14px] bg-accent text-base font-semibold text-[#052e16] transition hover:bg-accent-fg disabled:opacity-40"
      >
        {busy ? "Checking…" : "Join the room"}
      </button>
      <p className="text-[13px] text-zinc-400">Next, you&apos;ll sign in with Slack.</p>
    </form>
  );
}
