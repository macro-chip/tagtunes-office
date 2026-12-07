// App-level Spotify access (client credentials). Used for search so it never
// depends on the host's short-lived (1 hour) user token.

export type SpotifyTrack = {
  id: string;
  name: string;
  uri: string;
  artists: Array<{ name: string }>;
  album: { images: Array<{ url: string }> };
  explicit?: boolean;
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

// Spotify's own "explicit" mark for each track URI. Best effort: a URI missing from the result is unknown, not clean.
const explicitCache = new Map<string, boolean>();

export async function getExplicitFlags(uris: string[]): Promise<Record<string, boolean>> {
  const ids = [...new Set(uris.map((u) => u.match(/^spotify:track:([A-Za-z0-9]{22})$/)?.[1]).filter((x): x is string => !!x))];
  const missing = ids.filter((id) => !explicitCache.has(id));
  if (missing.length > 0) {
    try {
      const token = await getAppToken();
      const market = process.env.SPOTIFY_MARKET ?? "NZ";
      for (let i = 0; i < missing.length; i += 50) {
        const chunk = missing.slice(i, i + 50);
        const res = await fetch(`https://api.spotify.com/v1/tracks?ids=${chunk.join(",")}&market=${market}`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (!res.ok) break;
        const data = await res.json();
        for (const t of data.tracks ?? []) if (t?.id) explicitCache.set(t.id, !!t.explicit);
      }
    } catch (err) {
      console.error("explicit lookup failed", err);
    }
  }
  const out: Record<string, boolean> = {};
  for (const id of ids) if (explicitCache.has(id)) out[`spotify:track:${id}`] = explicitCache.get(id)!;
  return out;
}
