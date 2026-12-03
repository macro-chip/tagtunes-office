"use client";

import GuestJoin from "@/app/components/GuestJoin";

type Props = {
  onHostAction: () => void;
  onJoinAction: (code: string) => void;
  hostName: string | undefined;
};

export default function Landing({ onHostAction, onJoinAction, hostName }: Props) {
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col gap-7 px-6 pb-10 pt-12 sm:justify-center">
      <div className="flex flex-col gap-3">
        <span className="flex items-center gap-2 text-sm text-zinc-400">
          <span className="h-2.5 w-2.5 rounded-full bg-accent-fg" aria-hidden="true" />
          Office Jukebox
        </span>
        <h1 className="font-display text-[44px] font-extrabold leading-none tracking-[-0.03em]">Pick the next song.</h1>
        <p className="text-base leading-relaxed text-zinc-400">Queue songs for the office speaker and vote on what&apos;s playing.</p>
      </div>

      <div className="flex-1 sm:hidden" />

      <GuestJoin onJoinAction={onJoinAction} />

      <button
        onClick={onHostAction}
        className="flex h-[52px] items-center justify-center gap-2 rounded-[14px] border border-line text-[15px] font-medium transition hover:bg-raised"
      >
        {hostName ? `Host as ${hostName}` : "Host a room"}
        {!hostName && <span className="text-zinc-400">· log in with Spotify</span>}
      </button>
    </main>
  );
}
