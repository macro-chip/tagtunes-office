import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { encode, getToken } from "next-auth/jwt";
import type { JWT } from "next-auth/jwt";
import { randomBytes } from "crypto";
import { authOptions } from "@/app/api/auth/[...nextauth]/route";
import { isOfficeHost } from "@/lib/hostAuth";

// Lets the host attach their Slack identity to their Spotify host login, so songs they queue from the
// host screen carry their Slack name and id (same as /jukebox and a guest sign-in), with no second tab.
//   GET /api/link-slack          -> send the host to Slack
//   GET /api/link-slack?code=... -> Slack sends them back here
//   GET /api/link-slack?unlink=1 -> remove the link

const STATE_COOKIE = "slack_link_state";
const base = (req: NextRequest) => (process.env.NEXTAUTH_URL ?? req.nextUrl.origin).replace(/\/$/, "");
const secure = () => process.env.NEXTAUTH_URL?.startsWith("https://") ?? !!process.env.VERCEL;
const sessionCookie = () => `${secure() ? "__Secure-" : ""}next-auth.session-token`;

function done(req: NextRequest, status: string) {
  const res = NextResponse.redirect(`${base(req)}/?slack=${status}`);
  res.cookies.delete(STATE_COOKIE);
  return res;
}

export async function GET(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.spotifyId || !(await isOfficeHost(session))) {
    return NextResponse.json({ error: "Only the host can connect Slack. Log in as host first." }, { status: 403 });
  }
  const token = await getToken({ req });
  // Older host sessions have no `provider` field, so go by the Spotify id, which only a host login has.
  if (!token) {
    return NextResponse.json({ error: "Couldn't read your login cookie. Log out, log in as host again, then retry." }, { status: 403 });
  }
  if (!token.spotifyId) {
    return NextResponse.json({ error: "This login isn't a host login. Log in as host with Spotify first." }, { status: 403 });
  }

  const p = req.nextUrl.searchParams;
  const redirectUri = `${base(req)}/api/link-slack`;

  async function save(next: JWT) {
    const value = await encode({ token: next, secret: process.env.NEXTAUTH_SECRET! });
    if (value.length > 3900) throw new Error("session too large");
    const res = done(req, next.slackUserId ? "linked" : "unlinked");
    res.cookies.set(sessionCookie(), value, { httpOnly: true, sameSite: "lax", path: "/", secure: secure(), maxAge: 30 * 24 * 3600 });
    return res;
  }

  if (p.get("unlink")) {
    const { slackUserId, slackName, ...rest } = token!;
    void slackUserId;
    void slackName;
    return save({ ...rest, provider: "spotify", userId: `spotify:${token!.spotifyId}` });
  }

  // Step 1: off to Slack.
  if (!p.get("code")) {
    const state = randomBytes(16).toString("hex");
    const url = new URL("https://slack.com/openid/connect/authorize");
    url.search = new URLSearchParams({
      response_type: "code",
      scope: "openid profile email",
      client_id: process.env.SLACK_CLIENT_ID!,
      redirect_uri: redirectUri,
      state,
      ...(process.env.SLACK_TEAM_ID ? { team: process.env.SLACK_TEAM_ID } : {}),
    }).toString();
    const res = NextResponse.redirect(url);
    res.cookies.set(STATE_COOKIE, state, { httpOnly: true, sameSite: "lax", path: "/api/link-slack", secure: secure(), maxAge: 600 });
    return res;
  }

  // Step 2: back from Slack. The state must match the one we set for this browser.
  if (!p.get("state") || p.get("state") !== req.cookies.get(STATE_COOKIE)?.value) return done(req, "failed");

  const tokenRes = await fetch("https://slack.com/api/openid.connect.token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: process.env.SLACK_CLIENT_ID!,
      client_secret: process.env.SLACK_CLIENT_SECRET!,
      code: p.get("code")!,
      redirect_uri: redirectUri,
      grant_type: "authorization_code",
    }),
  });
  const grant = await tokenRes.json().catch(() => null);
  if (!grant?.ok || !grant.access_token) return done(req, "failed");

  const infoRes = await fetch("https://slack.com/api/openid.connect.userInfo", {
    headers: { Authorization: `Bearer ${grant.access_token}` },
  });
  const info = await infoRes.json().catch(() => null);
  const slackId: string | undefined = info?.["https://slack.com/user_id"] ?? info?.sub;
  if (!info?.ok || !slackId) return done(req, "failed");

  // Same rule as guest sign-in: only people in our own workspace.
  const team = process.env.SLACK_TEAM_ID;
  if (team && info["https://slack.com/team_id"] !== team) return done(req, "failed");

  return save({ ...token!, provider: "spotify", slackUserId: `slack:${slackId}`, slackName: info.name ?? undefined, userId: `slack:${slackId}` });
}
