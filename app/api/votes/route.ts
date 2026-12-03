import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/app/api/auth/[...nextauth]/route";
import { getRequester } from "@/lib/identity";
import { castVote, summary, targetForCurrent, targetForItem } from "@/lib/votes";

const noAuth = () => NextResponse.json({ error: "Please sign in to vote.", reason: "auth" }, { status: 401 });

// GET /api/votes?room=<code> — tallies for the queue and the current song, plus your own votes
export async function GET(req: NextRequest) {
  const me = getRequester(await getServerSession(authOptions));
  if (!me) return noAuth();
  const room = req.nextUrl.searchParams.get("room")?.toUpperCase();
  if (!room) return NextResponse.json({ error: "Missing room" }, { status: 400 });
  return NextResponse.json(await summary(room, me.id));
}

// POST /api/votes — { room, vote: 1 | -1, queue_item_id? , current?: true }
export async function POST(req: NextRequest) {
  const me = getRequester(await getServerSession(authOptions));
  if (!me) return noAuth();

  const { room, vote, queue_item_id, current } = await req.json();
  if (!room || (vote !== 1 && vote !== -1) || (!queue_item_id && !current)) {
    return NextResponse.json({ error: "Bad vote." }, { status: 400 });
  }
  const roomId = String(room).toUpperCase();
  const target = current ? await targetForCurrent(roomId) : await targetForItem(roomId, String(queue_item_id));
  if (!target) return NextResponse.json({ error: "That song isn't there any more." }, { status: 404 });

  const result = await castVote(target, me, vote);
  if (!result.ok) return NextResponse.json({ error: result.message }, { status: 403 });
  return NextResponse.json(result.tally);
}
