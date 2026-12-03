"use client";

import { signIn } from "next-auth/react";

// Staff must sign in with Slack before they can see or queue anything.
export default function GuestSignIn() {
  return (
    <div className="mx-auto w-full max-w-md">
      <div className="flex flex-col gap-4 rounded-3xl border border-white/10 bg-surface p-6 shadow-[0_-20px_60px_rgba(0,0,0,0.5)]">
        <div className="flex h-12 w-12 items-center justify-center rounded-[14px] bg-accent-fg/10">
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#4ade80" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M9 18V5l12-2v13" />
            <circle cx="6" cy="18" r="3" />
            <circle cx="18" cy="16" r="3" />
          </svg>
        </div>
        <h2 className="font-display text-[26px] font-bold leading-[1.1] tracking-tight">Sign in with Slack to join</h2>
        <p className="text-[15px] leading-relaxed text-zinc-300">
          The jukebox is for people in our Slack workspace. Once you&apos;re in, you can add songs and vote.
        </p>
        <div className="flex gap-2.5 rounded-xl bg-bg p-3 text-sm leading-snug text-zinc-400">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" className="mt-px shrink-0" aria-hidden="true">
            <circle cx="12" cy="12" r="9" />
            <path d="M12 8h.01M11 12h1v4h1" />
          </svg>
          <span>Everyone can see who picked each song, and we keep a play history.</span>
        </div>
        <button
          onClick={() => signIn("slack", { callbackUrl: window.location.href })}
          className="h-14 rounded-[14px] bg-zinc-50 text-base font-semibold text-bg transition hover:bg-white"
        >
          Sign in with Slack
        </button>
      </div>
    </div>
  );
}
