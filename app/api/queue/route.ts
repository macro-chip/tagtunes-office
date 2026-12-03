import { NextRequest, NextResponse, after } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { getServerSession } from "next-auth";
import { authOptions } from "@/app/api/auth/[...nextauth]/route";
import { addTrackToQueue, removeOwnSong } from "@/lib/queue";
import { tick } from "@/lib/playback";
import { getRequester } from "@/lib/identity";
import { fromQueueRows, logActivity } from "@/lib/activity";

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!
);

// GET /api/queue?room_id=<code> — fetch queue for a room
export async function GET(req: NextRequest) {
  const room_id = req.nextUrl.searchParams.get("room_id");

  if (!room_id) {
    return NextResponse.json({ error: "Missing room_id" }, { status: 400 });
  }

  const { data, error } = await supabase
    .from("queue_items")
    .select("*")
    .eq("room_id", room_id)
    .order("position", { ascending: true });

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json(data);
}

// POST /api/queue — add a song
export async function POST(req: NextRequest) {
  // Everyone must be signed in; who they are comes from the login, not from the request.
  const session = await getServerSession(authOptions);
  const requester = getRequester(session);
  if (!requester) {
    return NextResponse.json({ error: "Please sign in to queue songs.", reason: "auth" }, { status: 401 });
  }

  const { room_id, track_uri, track_name, artist, album_image } = await req.json();

  if (!room_id || !track_uri || !track_name || !artist) {
    return NextResponse.json({ error: "Missing required fields" }, { status: 400 });
  }

  // Limit + duplicate checks live in addTrackToQueue (the host is exempt from the limit).
  const result = await addTrackToQueue({
    roomId: room_id,
    trackUri: track_uri,
    trackName: track_name,
    artist,
    albumImage: album_image,
    addedBy: requester.name,
    addedById: requester.id,
    requesterSpotifyId: session?.user?.spotifyId,
  });

  if (!result.ok) {
    return NextResponse.json({ error: result.message, reason: result.reason }, { status: result.status });
  }

  after(() => tick(room_id));
  return NextResponse.json(result.item, { status: 201 });
}

// PATCH /api/queue — reorder a song (fractional indexing)
// Body: { id, above_position, below_position, new_played }  (votes now go through /api/votes)
// Don't pass above_position to move to top, don't pass for below_position to move to bottom
// Don't pass both to not move.
// Don't pass new_played if not updating
export async function PATCH(req: NextRequest) {
  const { id, above_position, below_position, new_played } = await req.json();

  if (!id) {
    return NextResponse.json({ error: "Missing item id" }, { status: 400 });
  }

  const patchSession = await getServerSession(authOptions);
  if (!getRequester(patchSession)) {
    return NextResponse.json({ error: "Please sign in.", reason: "auth" }, { status: 401 });
  }
  const movesOrPlays = above_position !== undefined || below_position !== undefined || new_played !== undefined;
  if (movesOrPlays && !patchSession?.user?.spotifyId) {
    return NextResponse.json({ error: "Only the host can do that." }, { status: 403 });
  }

  let newPosition;

  if (above_position == undefined && below_position == undefined) {
    newPosition = undefined;
  } else if (above_position == undefined) {
    // Moving to top
    newPosition = below_position - 500;
  } else if (below_position == undefined) {
    // Moving to bottom
    newPosition = above_position + 1000;
  } else {
    // Between two items
    newPosition = (above_position + below_position) / 2;
  }

  // A song that starts playing goes to the end of the position range, so played songs stay in play order.
  if (new_played === true && newPosition === undefined) {
    const { data: item } = await supabase.from("queue_items").select("room_id").eq("id", id).maybeSingle();
    if (item) {
      const { data: top } = await supabase
        .from("queue_items")
        .select("position")
        .eq("room_id", item.room_id)
        .order("position", { ascending: false })
        .limit(1)
        .maybeSingle();
      newPosition = (top?.position ?? 0) + 1000;
    }
  }

  const updateJson = {
    ...(newPosition !== undefined && { position: newPosition }),
    ...(new_played !== undefined && { played: new_played }),
  };

  const { data, error } = await supabase
    .from("queue_items")
    .update(updateJson)
    .eq("id", id)
    .select()
    .single();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json(data);
}

// DELETE /api/queue?id=<uuid> — remove a song (host only)
export async function DELETE(req: NextRequest) {
  // DELETE /api/queue?room_id=<code> — reset: remove every song in the room (host only)
  const roomToReset = req.nextUrl.searchParams.get("room_id");
  if (roomToReset) {
    const hostSession = await getServerSession(authOptions);
    if (!hostSession?.user?.spotifyId) {
      return NextResponse.json({ error: "Only the host can reset the queue" }, { status: 401 });
    }
    const { data: targetRoom } = await supabase
      .from("rooms")
      .select("host_id")
      .eq("id", roomToReset)
      .maybeSingle();
    if (!targetRoom || targetRoom.host_id !== hostSession.user.spotifyId) {
      return NextResponse.json({ error: "Only the host can reset the queue" }, { status: 403 });
    }
    const { data: waiting } = await supabase.from("queue_items").select("*").eq("room_id", roomToReset).eq("played", false);
    await logActivity(...fromQueueRows(waiting ?? [], "removed", { actor: "host", note: "queue reset" }));
    const { error: resetError } = await supabase.from("queue_items").delete().eq("room_id", roomToReset);
    if (resetError) {
      return NextResponse.json({ error: resetError.message }, { status: 500 });
    }
    return NextResponse.json({ success: true });
  }

  const id = req.nextUrl.searchParams.get("id");

  if (!id) {
    return NextResponse.json({ error: "Missing item id" }, { status: 400 });
  }

  const session = await getServerSession(authOptions);
  const requester = getRequester(session);
  if (!requester) {
    return NextResponse.json({ error: "Please sign in.", reason: "auth" }, { status: 401 });
  }

  // Staff can take back their own songs; only the host can remove anyone else's.
  if (!session?.user?.spotifyId) {
    const { data: own } = await supabase.from("queue_items").select("room_id").eq("id", id).maybeSingle();
    if (!own) return NextResponse.json({ error: "That song has already gone." }, { status: 404 });
    const removed = await removeOwnSong(own.room_id, requester.id, id);
    if (!removed.ok) return NextResponse.json({ error: removed.message }, { status: removed.status });
    return NextResponse.json({ success: true });
  }

  const { data: item } = await supabase.from("queue_items").select("*").eq("id", id).maybeSingle();
  const { data: room } = item
    ? await supabase.from("rooms").select("host_id").eq("id", item.room_id).maybeSingle()
    : { data: null };

  if (!room || room.host_id !== session.user.spotifyId) {
    return NextResponse.json({ error: "Only the host can remove songs" }, { status: 403 });
  }

  if (item && !item.played) await logActivity(...fromQueueRows([item], "removed", { actor: "host" }));
  const { error } = await supabase
    .from("queue_items")
    .delete()
    .eq("id", id);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ success: true });
}
