import { supabaseAdmin } from "@/lib/supabase";

// Returns a valid access token for the room's host, refreshing (and saving) it when it's about to expire.
export async function getHostToken(roomId: string): Promise<string | null> {
  const { data: room } = await supabaseAdmin
    .from("rooms")
    .select("access_token, refresh_token, token_expires_at")
    .eq("id", roomId)
    .maybeSingle();
  if (!room) return null;

  const expires = Number(room.token_expires_at ?? 0);
  if (room.access_token && expires > Date.now() + 60_000) return room.access_token;
  if (!room.refresh_token) return null; // host needs to log in again

  const res = await fetch("https://accounts.spotify.com/api/token", {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
      Authorization: `Basic ${Buffer.from(
        `${process.env.SPOTIFY_CLIENT_ID}:${process.env.SPOTIFY_CLIENT_SECRET}`
      ).toString("base64")}`,
    },
    body: new URLSearchParams({ grant_type: "refresh_token", refresh_token: room.refresh_token }),
  });
  if (!res.ok) return null;

  const data = await res.json();
  await supabaseAdmin
    .from("rooms")
    .update({
      access_token: data.access_token,
      token_expires_at: Date.now() + data.expires_in * 1000,
      // Spotify sometimes rotates the refresh token.
      ...(data.refresh_token ? { refresh_token: data.refresh_token } : {}),
    })
    .eq("id", roomId);

  return data.access_token;
}

export function spotifyFetch(token: string, path: string, init: RequestInit = {}) {
  return fetch(`https://api.spotify.com/v1${path}`, {
    ...init,
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json", ...init.headers },
  });
}
