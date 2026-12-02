// App-level Spotify access (client credentials). Used for search so it never
// depends on the host's short-lived (1 hour) user token.

export type SpotifyTrack = {
  id: string;
  name: string;
  uri: string;
  artists: Array<{ name: string }>;
  album: { images: Array<{ url: string }> };
};

let cached: { token: string; expires: number } | null = null;

async function getAppToken(): Promise<string> {
  if (cached && Date.now() < cached.expires - 60_000) return cached.token;

  const basic = Buffer.from(
    `${process.env.SPOTIFY_CLIENT_ID}:${process.env.SPOTIFY_CLIENT_SECRET}`
  ).toString("base64");

  const res = await fetch("https://accounts.spotify.com/api/token", {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
      Authorization: `Basic ${basic}`,
    },
    body: "grant_type=client_credentials",
  });

  if (!res.ok) throw new Error(`Spotify token request failed (${res.status})`);
  const data = await res.json();
  cached = { token: data.access_token, expires: Date.now() + data.expires_in * 1000 };
  return cached.token;
}

export async function searchTracks(query: string, limit = 10): Promise<SpotifyTrack[]> {
  const token = await getAppToken();
  const market = process.env.SPOTIFY_MARKET ?? "NZ";
  const url =
    `https://api.spotify.com/v1/search?q=${encodeURIComponent(query)}` +
    `&type=track&limit=${limit}&market=${market}`;

  const res = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
  if (!res.ok) throw new Error(`Spotify search failed (${res.status})`);

  const data = await res.json();
  return data.tracks?.items ?? [];
}

// Accepts a playlist URL, a spotify:playlist: URI, or a bare 22-char ID.
export function parsePlaylistId(input: string): string | null {
  const trimmed = input.trim();
  const match =
    trimmed.match(/playlist[/:]([A-Za-z0-9]{22})/) ?? trimmed.match(/^([A-Za-z0-9]{22})$/);
  return match ? match[1] : null;
}
