import { NextRequest, NextResponse } from "next/server";
import { getOfficeRoom } from "@/lib/queue";
import { tick } from "@/lib/playback";

// GET /api/cron/tick — called every minute by Vercel Cron (see vercel.json).
export async function GET(req: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) {
    return new NextResponse("Unauthorized", { status: 401 });
  }

  const room = await getOfficeRoom();
  if (!room) return NextResponse.json({ status: "no-room" });

  return NextResponse.json(await tick(room.id));
}
