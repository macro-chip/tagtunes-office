import type { Session } from "next-auth";

// Who is making this request? Comes only from the login session, never from the browser's request body.
export function getRequester(session: Session | null): { id: string; name: string } | null {
  const id = session?.user?.userId;
  const provider = session?.user?.provider;
  if (!id || (provider !== "slack" && provider !== "spotify")) return null;
  return { id, name: session?.user?.name ?? id.split(":")[1] ?? "Guest" };
}
