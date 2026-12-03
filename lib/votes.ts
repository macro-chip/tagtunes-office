import { supabaseAdmin } from "@/lib/supabase";
import { getNowPlaying } from "@/lib/nowPlaying";

export type VoteTarget = {
  roomId: string;
  queueItemId: string | null; // null = a fill playlist song
  trackUri: string;
  trackName: string;
  artist: string;
  pickedById: string | null;
  pickedBy: string | null;
};

export type Tally = { up: number; down: number; mine: 0 | 1 | -1 };

export async function targetForItem(roomId: string, itemId: string): Promise<VoteTarget | null> {
  const { data } = await supabaseAdmin.from("queue_items").select("*").eq("id", itemId).eq("room_id", roomId).maybeSingle();
  if (!data) return null;
  return {
    roomId,
    queueItemId: data.id,
    trackUri: data.track_uri,
    trackName: data.track_name,
    artist: data.artist,
    pickedById: data.added_by_id ?? null,
    pickedBy: data.added_by ?? null,
  };
}

// The song that is playing right now (from the queue or the fill playlist).
export async function targetForCurrent(roomId: string): Promise<VoteTarget | null> {
  const np = await getNowPlaying(roomId);
  if (!np.track) return null;
  if (np.source === "queue" && np.itemId) {
    const t = await targetForItem(roomId, np.itemId);
    if (t) return t;
  }
  return {
    roomId,
    queueItemId: null,
    trackUri: np.track.uri,
    trackName: np.track.name,
    artist: np.track.artists,
    pickedById: null,
    pickedBy: null,
  };
}

export async function tally(t: VoteTarget, voterId: string): Promise<Tally> {
  const base = supabaseAdmin.from("song_votes").select("vote, voter_id");
  const { data } = t.queueItemId
    ? await base.eq("queue_item_id", t.queueItemId)
    : await base.is("queue_item_id", null).eq("track_uri", t.trackUri).eq("room_id", t.roomId);
  const rows = (data ?? []) as { vote: number; voter_id: string }[];
  const mine = rows.find((r) => r.voter_id === voterId)?.vote ?? 0;
  return { up: rows.filter((r) => r.vote === 1).length, down: rows.filter((r) => r.vote === -1).length, mine: mine as Tally["mine"] };
}

// Same vote again takes it back; the other vote switches it.
export async function castVote(
  t: VoteTarget,
  voter: { id: string; name: string },
  vote: 1 | -1
): Promise<{ ok: true; tally: Tally } | { ok: false; message: string }> {
  if (t.pickedById && t.pickedById === voter.id) {
    return { ok: false, message: "You can't vote on your own song." };
  }

  const mineQ = supabaseAdmin.from("song_votes").select("id, vote").eq("voter_id", voter.id);
  const { data: found } = t.queueItemId
    ? await mineQ.eq("queue_item_id", t.queueItemId).limit(1)
    : await mineQ.is("queue_item_id", null).eq("track_uri", t.trackUri).eq("room_id", t.roomId).limit(1);
  const existing = found?.[0];

  if (existing && existing.vote === vote) {
    await supabaseAdmin.from("song_votes").delete().eq("id", existing.id);
  } else if (existing) {
    await supabaseAdmin.from("song_votes").update({ vote, at: new Date().toISOString(), voter_name: voter.name }).eq("id", existing.id);
  } else {
    // A double click can race into the unique index; that's fine, the first vote stands.
    await supabaseAdmin.from("song_votes").insert({
      room_id: t.roomId,
      queue_item_id: t.queueItemId,
      track_uri: t.trackUri,
      track_name: t.trackName,
      artist: t.artist,
      picked_by_id: t.pickedById,
      picked_by: t.pickedBy,
      voter_id: voter.id,
      voter_name: voter.name,
      vote,
    });
  }
  return { ok: true, tally: await tally(t, voter.id) };
}

// Everything the page needs: tallies for the waiting songs and for what's playing.
export async function summary(roomId: string, voterId: string) {
  const { data: items } = await supabaseAdmin.from("queue_items").select("id").eq("room_id", roomId);
  const ids = (items ?? []).map((i) => i.id);
  const { data: rows } = ids.length
    ? await supabaseAdmin.from("song_votes").select("queue_item_id, vote, voter_id").in("queue_item_id", ids)
    : { data: [] };

  const byItem: Record<string, Tally> = {};
  for (const r of rows ?? []) {
    const e = (byItem[r.queue_item_id] ??= { up: 0, down: 0, mine: 0 });
    if (r.vote === 1) e.up++;
    else e.down++;
    if (r.voter_id === voterId) e.mine = r.vote as 1 | -1;
  }

  const cur = await targetForCurrent(roomId);
  const current = cur ? { itemId: cur.queueItemId, ...(await tally(cur, voterId)) } : null;
  return { items: byItem, current };
}
