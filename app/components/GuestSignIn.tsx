"use client";

import { signIn } from "next-auth/react";

// Staff must sign in with Slack before they can see or queue anything.
export default function GuestSignIn() {
  return (
    <div className="bg-zinc-900 rounded-2xl p-5 flex flex-col gap-4">
      <div>
        <p className="font-semibold mb-1">Who are you?</p>
        <p className="text-sm text-zinc-400">
          Sign in with Slack so everyone can see who picked each song. You need to do this before you can queue.
        </p>
      </div>

      <button
        onClick={() => signIn("slack", { callbackUrl: window.location.href })}
        className="w-full bg-white hover:bg-zinc-200 transition text-black font-bold py-3 rounded-full text-sm"
      >
        Continue with Slack
      </button>
    </div>
  );
}
