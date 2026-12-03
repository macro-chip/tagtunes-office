import { NextRequest, NextResponse } from "next/server";
import { verifySlackRequest } from "@/lib/slack";
import { searchTracks } from "@/lib/spotify";
import { banUser, formatTime, getOfficeRoom, liftTimeout, removeOwnSong, setUserLimit, timeoutUser } from "@/lib/queue";
import { skipCurrent, tick } from "@/lib/playback";
import { getJukebox, pauseIfOnSpeaker, turnOff, turnOn } from "@/lib/jukebox";
import { castVote, tally, targetForCurrent } from "@/lib/votes";
import { getAdminIds } from "@/lib/admins";
import { getNowPlaying } from "@/lib/nowPlaying";
import { orderUpcoming } from "@/lib/order";
import { supabaseAdmin } from "@/lib/supabase";
import { describeHours, hoursFromRow } from "@/lib/hours";
import type { QueueItem } from "@/types/queue";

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
  "`/jukebox now` — what's playing right now",
  "`/jukebox queue` — what's coming up next",
  "`/jukebox remove` — take back the last song you queued (if it hasn't started)",
  "`/jukebox down` — thumbs down the song playing now (`/jukebox up` for a thumbs up)",
].join("\n");

const ADMIN_HELP = [
  "`/jukebox skip` — skip the current song",
  "`/jukebox off` — stop the jukebox and hand Spotify back to the host (`/jukebox on` starts it again; after office hours it runs for 2 hours)",
  "`/jukebox hours` — show the office hours (change them in the site's Settings tab)",
  "`/jukebox timeout @person [minutes]` — block someone from queueing (default 60, max 1440) and remove their waiting songs",
  "`/jukebox untimeout @person` — lift a timeout",
  "`/jukebox ban @person` — block someone from queueing until you unban them",
  "`/jukebox unban @person` — lift a ban (same as untimeout)",
  "`/jukebox limit @person 20` — personal song limit (1–50); `/jukebox limit @person reset` goes back to the room limit",
].join("\n");

const MENTION = /<@([UW][A-Z0-9]+)(?:\|[^>]*)?>/;

// Admin-only commands. Returns a response if the text was an admin command, otherwise null.
async function handleAdmin(text: string, adminId: string, admins: Set<string>): Promise<NextResponse | null> {
  const lower = text.toLowerCase();

  if (lower === "off" || lower === "stop" || lower === "on" || lower === "start") {
    const room = await getOfficeRoom();
    if (!room) return reply("No room is set up yet.");
    if (lower === "off" || lower === "stop") {
      await pauseIfOnSpeaker(room.id).catch(() => {});
      await turnOff(room.id, `Switched off by an admin in Slack.`, `slack:${adminId}`);
      return reply(`⏹ <@${adminId}> switched the jukebox off. Spotify is back to normal.`, { public: true });
    }
    if (!(await getJukebox(room.id)).deviceId) {
      return reply("Pick the speaker device first: open the site as host and choose it in the player.");
    }
    const { overrideUntil } = await turnOn(room.id, `slack:${adminId}`);
    await tick(room.id);
    return reply(
      `▶️ <@${adminId}> switched the jukebox on${overrideUntil ? ` (outside office hours, so it runs until ${formatTime(overrideUntil)})` : ""}.`,
      { public: true }
    );
  }

  if (lower === "hours") {
    const room = await getOfficeRoom();
    if (!room) return reply("No room is set up yet.");
    const { data } = await supabaseAdmin
      .from("rooms")
      .select("hours_enabled, hours_start, hours_end, hours_days, hours_override_until")
      .eq("id", room.id)
      .maybeSingle();
    return reply(`🕗 ${describeHours(hoursFromRow(data))}`);
  }

  if (lower === "skip") {
    const room = await getOfficeRoom();
    if (!room) return reply("No room is set up yet.");
    if (!(await getJukebox(room.id)).enabled) return reply("The jukebox is switched off, so there's nothing to skip.");
    const ok = await skipCurrent(room.id, `slack:${adminId}`);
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
    if (admins.has(target)) return reply("You can't time out an admin.");
    const minutesText = text.replace(MENTION, "").match(/\d+/)?.[0];
    const minutes = Math.min(Math.max(Number(minutesText ?? 60), 1), 1440);

    const room = await getOfficeRoom();
    const { until, removed, alreadyInSpotifyQueue } = await timeoutUser(
      `slack:${target}`,
      minutes,
      `slack:${adminId}`,
      room?.id
    );

    const lines = [
      `⏱ <@${target}> is on a timeout until ${formatTime(until)} (${minutes} min) and can't queue songs.`,
      removed > 0 ? `Removed ${removed} of their waiting song${removed === 1 ? "" : "s"}.` : "",
      alreadyInSpotifyQueue ? "One of their songs was already lined up and will still play." : "",
    ].filter(Boolean);
    return reply(lines.join(" "), { public: true });
  }

  if (lower.startsWith("untimeout") || lower.startsWith("unban")) {
    const m = text.match(MENTION);
    if (!m) return reply("Mention the person, e.g. `/jukebox unban @name`.");
    const lifted = await liftTimeout(`slack:${m[1]}`, `slack:${adminId}`);
    return lifted
      ? reply(`✅ <@${m[1]}> can queue songs again.`, { public: true })
      : reply(`<@${m[1]}> wasn't blocked.`);
  }

  if (lower.startsWith("ban")) {
    const m = text.match(MENTION);
    if (!m) return reply("Mention the person to ban, e.g. `/jukebox ban @name`. Pick them from Slack's suggestion list.");
    if (admins.has(m[1])) return reply("You can't ban an admin.");
    const room = await getOfficeRoom();
    const { removed } = await banUser(`slack:${m[1]}`, `slack:${adminId}`, room?.id);
    return reply(
      `🚫 <@${m[1]}> is blocked from queueing songs.${removed ? ` Removed ${removed} of their waiting song${removed === 1 ? "" : "s"}.` : ""}`,
      { public: true }
    );
  }

  if (lower.startsWith("limit")) {
    const m = text.match(MENTION);
    const rest = text.replace(MENTION, "").replace(/^limit/i, "").trim().toLowerCase();
    if (!m || !rest) return reply("Use `/jukebox limit @name 20`, or `/jukebox limit @name reset`.");
    if (rest === "reset") {
      await setUserLimit(`slack:${m[1]}`, null, `slack:${adminId}`);
      return reply(`<@${m[1]}> is back on the room's song limit.`, { public: true });
    }
    const n = Number(rest);
    if (!Number.isInteger(n) || n < 1 || n > 50) return reply("The limit must be a whole number from 1 to 50.");
    await setUserLimit(`slack:${m[1]}`, n, `slack:${adminId}`);
    return reply(`<@${m[1]}> can now have up to ${n} song${n === 1 ? "" : "s"} waiting.`, { public: true });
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

  const admins = await getAdminIds();
  const isAdmin = admins.has(userId);

  if (isAdmin) {
    const handled = await handleAdmin(text, userId, admins);
    if (handled) return handled;
  }

  // Keep the music chatter in one channel.
  const allowed = process.env.SLACK_ALLOWED_CHANNEL_ID;
  if (allowed && channelId !== allowed) {
    return reply("Please use `/jukebox` in the office music channel so everyone can see what's queued.");
  }

  const voteWord = text.toLowerCase();
  const vote = ["down", "downvote", "thumbsdown", "👎", "-1"].includes(voteWord)
    ? -1
    : ["up", "upvote", "thumbsup", "👍", "+1"].includes(voteWord)
      ? 1
      : 0;
  if (vote !== 0) {
    const room = await getOfficeRoom();
    const target = room ? await targetForCurrent(room.id) : null;
    if (!room || !target) return reply("Nothing is playing right now.");
    const result = await castVote(target, { id: `slack:${userId}`, name: params.get("user_name") ?? "Slack user" }, vote);
    if (!result.ok) return reply(result.message);
    const { up, down, mine } = result.tally;
    const label = `*${target.trackName}* — ${target.artist}`;
    const head =
      mine === 0 ? `Took back your vote on ${label}.` : `${mine === 1 ? "👍" : "👎"} You voted ${mine === 1 ? "up" : "down"} ${label}.`;
    return reply(`${head} Now 👍 ${up} · 👎 ${down}.`);
  }

  const word = text.toLowerCase();
  if (word === "now" || word === "queue" || word === "next" || word === "remove" || word === "undo") {
    const room = await getOfficeRoom();
    if (!room) return reply("No room is set up yet.");

    if (word === "remove" || word === "undo") {
      const r = await removeOwnSong(room.id, `slack:${userId}`);
      return reply(r.ok ? `🗑 Took *${r.track}* out of the queue.` : r.message);
    }

    if (word === "now") {
      const np = await getNowPlaying(room.id);
      if (np.status === "off") return reply(`⏹ The jukebox is switched off right now.${np.note ? ` ${np.note}` : ""}`);
      if (!np.track) return reply("Nothing is playing right now.");
      const target = await targetForCurrent(room.id);
      const votes = target ? await tally(target, `slack:${userId}`) : null;
      const by = np.source === "queue" && np.addedBy ? `picked by ${np.addedBy}` : "from the fill playlist";
      return reply(
        `${np.isPlaying ? "▶️" : "⏸"} *${np.track.name}* — ${np.track.artists} (${by})${votes ? `  👍 ${votes.up} · 👎 ${votes.down}` : ""}`
      );
    }

    const { data: rows } = await supabaseAdmin.from("queue_items").select("*").eq("room_id", room.id);
    const upcoming = orderUpcoming((rows ?? []) as QueueItem[]);
    if (upcoming.length === 0) return reply("Nothing is queued, so the fill playlist is playing. Add a song with `/jukebox <song and artist>`.");
    const lines = upcoming.slice(0, 8).map((q, i) => `${i + 1}. *${q.track_name}* — ${q.artist} (${q.added_by})`);
    const more = upcoming.length > 8 ? `\n…and ${upcoming.length - 8} more.` : "";
    return reply(`*Up next*\n${lines.join("\n")}${more}`);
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
