// The fill playlist, read server-side. The jukebox plays these tracks one at a time instead of handing
// Spotify the whole playlist, so Spotify (autoplay, Smart Shuffle, a leftover queue) can't pick songs for us.

const TTL_MS = 10 * 60_000;
const MAX_PAGES = 10; // 1000 tracks

const cache = new Map<string, { at: number; uris: string[] }>();
const recent = new Map<string, string[]>(); // best effort: lost on a cold start, which only means a repeat

// Every playable track URI in the playlist, or null if Spotify wouldn't give it to us.
export async function getFillTracks(token: string, playlistId: string): Promise<string[] | null> {
  const hit = cache.get(playlistId);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.uris;

  const uris: string[] = [];
  let url: string | null =
    `https://api.spotify.com/v1/playlists/${playlistId}/tracks?limit=100&market=from_token&fields=next,items(is_local,track(uri,type))`;
  for (let page = 0; url && page < MAX_PAGES; page++) {
    const res: Response = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
    if (!res.ok) return hit?.uris ?? null; // keep using the old copy rather than playing nothing
    const data = await res.json();
    for (const it of data.items ?? []) {
      if (!it.is_local && it.track?.type === "track" && it.track.uri) uris.push(it.track.uri);
    }
    url = data.next ?? null;
  }
  cache.set(playlistId, { at: Date.now(), uris });
  return uris;
}

// A random track that hasn't played lately.
export function pickFillTrack(roomId: string, uris: string[], currentUri?: string | null): string | null {
  if (uris.length === 0) return null;
  const avoid = new Set([...(recent.get(roomId) ?? []), ...(currentUri ? [currentUri] : [])]);
  const fresh = uris.filter((u) => !avoid.has(u));
  const pool = fresh.length > 0 ? fresh : uris;
  const choice = pool[Math.floor(Math.random() * pool.length)];
  recent.set(roomId, [...(recent.get(roomId) ?? []), choice].slice(-Math.min(10, Math.floor(uris.length / 2))));
  return choice;
}
