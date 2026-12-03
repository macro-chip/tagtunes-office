"use client";

import { signIn, useSession } from "next-auth/react";
import { useRouter } from "next/navigation";
import Landing from "@/app/components/Landing";

export default function Home() {
  const { data: session } = useSession();
  const router = useRouter();

  const handleHost = async () => {
    if (session?.user?.spotifyId) {
      const r = await fetch("/api/rooms", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: "My Room" }),
      });
      const d = await r.json();
      router.push(`/${d.id}`);
    } else {
      await signIn("spotify");
    }
  };

  return (
    <Landing
      onHostAction={handleHost}
      onJoinAction={(code) => router.push(`/${code}`)}
      hostName={session?.user?.spotifyId ? (session.user.name ?? undefined) : undefined}
    />
  );
}