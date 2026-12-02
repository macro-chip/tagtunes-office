import { NextRequest, NextResponse } from "next/server";
import { verifySlackRequest } from "@/lib/slack";
import { searchTracks } from "@/lib/spotify";
import { formatTime, getOfficeRoom, liftTimeout, timeoutUser } from "@/lib/queue";
import { skipCurrent } from "@/lib/playback";

function reply(text: string, opts: { public?: boolean; blocks?: unknown[] } = {}) {
  return NextResponse.json({
    response_type: opts.public ? "in_channel" : "ephemeral",
    text,
    ...(opts.blocks && { blocks: opts.blocks }),
  });
}

const HELP = [
  "*Office Jukebox*",
  "`/jukebox <song title and artist>` — search and queue a song",
].join("\n");

const ADMIN_HELP = [
  "`/jukebox skip` — skip the current song",
  "`/jukebox timeout @person [minutes]` — block someone from queueing (default 60, max 1440) and remove their waiting songs",
  "`/jukebox untimeout @person` — lift a timeout",
].join("\n");

const MENTION = /<@([UW][A-Z0-9]+)(?:\|[^>]*)?>/;

// Admin-only commands. Returns a response if the text was an admin command, otherwise null.
async function handleAdmin(text: string, adminId: string): Promise<NextResponse | null> {
  const lower = text.toLowerCase();

  if (lower === "skip") {
    const room = await getOfficeRoom();
    if (!room) return reply("No room is set up yet.");
    const ok = await skipCurrent(room.id);
    return ok
      ? reply(`⏭ <@${adminId}> skipped the current song.`, { public: true })
      : reply("Couldn't skip. Is the Spotify app open on the speaker device?");
  }

  if (lower.startsWith("timeout")) {
    const m = text.match(MENTION);
    if (!m) {
      return reply("Mention the person to time out, e.g. `/jukebox timeout @name 30`. Pick them from Slack's suggestion list.");
    }
    const target = m[1];
    const minutesText = text.replace(MENTION, "").match(/\d+/)?.[0];
    const minutes = Math.min(Math.max(Number(minutesText ?? 60), 1), 1440);

    const room = await getOfficeRoom();
    const { until, removed, alreadyInSpotifyQueue } = await timeoutUser(
      `slack:${target}`,
      minutes,
      adminId,
      room?.id
    );

    const lines = [
      `⏱ <@${target}> is on a timeout until ${formatTime(until)} (${minutes} min) and can't queue songs.`,
      removed > 0 ? `Removed ${removed} of their waiting song${removed === 1 ? "" : "s"}.` : "",
      alreadyInSpotifyQueue ? "One of their songs was already lined up and will still play." : "",
    ].filter(Boolean);
    return reply(lines.join(" "), { public: true });
  }

  if (lower.startsWith("untimeout")) {
    const m = text.match(MENTION);
    if (!m) return reply("Mention the person, e.g. `/jukebox untimeout @name`.");
    const lifted = await liftTimeout(`slack:${m[1]}`);
    return lifted
      ? reply(`✅ <@${m[1]}> can queue songs again.`, { public: true })
      : reply(`<@${m[1]}> wasn't on a timeout.`);
  }

  return null;
}

// POST /api/slack/command — handles `/jukebox ...`
export async function POST(req: NextRequest) {
  const raw = await req.text();
  if (!verifySlackRequest(req.headers, raw)) {
    return new NextResponse("Invalid signature", { status: 401 });
  }

  const params = new URLSearchParams(raw);
  // With escaping on, Slack turns & < > into entities; undo that for plain song searches.
  const text = (params.get("text") ?? "").trim();
  const searchText = text.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
  const userId = params.get("user_id") ?? "";
  const channelId = params.get("channel_id") ?? "";

  const admins = (process.env.SLACK_ADMIN_IDS ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  const isAdmin = admins.includes(userId);

  if (isAdmin) {
    const handled = await handleAdmin(text, userId);
    if (handled) return handled;
  }

  // Keep the music chatter in one channel.
  const allowed = process.env.SLACK_ALLOWED_CHANNEL_ID;
  if (allowed && channelId !== allowed) {
    return reply("Please use `/jukebox` in the office music channel so everyone can see what's queued.");
  }

  if (!text || text.toLowerCase() === "help") {
    return reply(isAdmin ? `${HELP}\n${ADMIN_HELP}` : HELP);
  }

  let tracks;
  try {
    tracks = await searchTracks(searchText, 5);
  } catch {
    return reply("Spotify search isn't working right now. Try again in a moment.");
  }

  if (tracks.length === 0) {
    return reply(`No songs found for "${searchText}". Try the title and the artist.`);
  }

  const blocks = [
    { type: "section", text: { type: "mrkdwn", text: `Results for *${searchText}* — pick one to queue:` } },
    ...tracks.map((t, i) => {
      const artist = t.artists.map((a) => a.name).join(", ");
      return {
        type: "section",
        text: { type: "mrkdwn", text: `*${t.name}*\n${artist}` },
        accessory: {
          type: "button",
          action_id: `queue_track_${i}`,
          text: { type: "plain_text", text: "Queue" },
          style: "primary",
          // Slack caps this at 2000 chars; this is well under.
          value: JSON.stringify({
            u: t.uri,
            n: t.name,
            a: artist,
            i: t.album.images[0]?.url ?? null,
          }),
        },
      };
    }),
  ];

  return reply(`Results for ${searchText}`, { blocks });
}
