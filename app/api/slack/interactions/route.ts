import { NextRequest, NextResponse, after } from "next/server";
import { isSlackResponseUrl, verifySlackRequest } from "@/lib/slack";
import { addTrackToQueue, getOfficeRoom } from "@/lib/queue";
import { tick } from "@/lib/playback";

async function respond(responseUrl: string, body: Record<string, unknown>) {
  if (!isSlackResponseUrl(responseUrl)) return;
  await fetch(responseUrl, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

// POST /api/slack/interactions — handles the "Queue" button presses
export async function POST(req: NextRequest) {
  const raw = await req.text();
  if (!verifySlackRequest(req.headers, raw)) {
    return new NextResponse("Invalid signature", { status: 401 });
  }

  const payload = JSON.parse(new URLSearchParams(raw).get("payload") ?? "{}");
  const action = payload.actions?.[0];

  if (payload.type !== "block_actions" || !String(action?.action_id ?? "").startsWith("queue_track")) {
    return new NextResponse(null, { status: 200 });
  }

  const responseUrl: string = payload.response_url;
  const userId: string = payload.user.id;
  const userName: string = payload.user.name ?? payload.user.username ?? "Slack user";

  let track: { u: string; n: string; a: string; i: string | null };
  try {
    track = JSON.parse(action.value);
  } catch {
    await respond(responseUrl, { replace_original: true, text: "Something went wrong with that button. Try `/jukebox` again." });
    return new NextResponse(null, { status: 200 });
  }

  const room = await getOfficeRoom();
  if (!room) {
    await respond(responseUrl, {
      replace_original: true,
      text: "The office jukebox isn't set up yet — the host needs to open the app and create a room first.",
    });
    return new NextResponse(null, { status: 200 });
  }

  const result = await addTrackToQueue({
    roomId: room.id,
    trackUri: track.u,
    trackName: track.n,
    artist: track.a,
    albumImage: track.i,
    addedBy: userName,
    addedById: `slack:${userId}`,
  });

  if (!result.ok) {
    await respond(responseUrl, { replace_original: true, text: result.message });
    return new NextResponse(null, { status: 200 });
  }

  after(() => tick(room.id));

  // Tell the channel what was queued, then remove the private result picker.
  await respond(responseUrl, {
    response_type: "in_channel",
    replace_original: false,
    text: `🎵 <@${userId}> queued *${track.n}* — ${track.a}`,
  });
  await respond(responseUrl, { delete_original: true });

  return new NextResponse(null, { status: 200 });
}
