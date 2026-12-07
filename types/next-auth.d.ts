import { DefaultSession } from "next-auth";

declare module "next-auth" {
  interface Session {
    accessToken?: string;
    error?: string;
    user: {
      // Who this person is everywhere in the app: "slack:U123" or "spotify:<id>"
      userId?: string;
      provider?: "spotify" | "slack";
      // Only set when logged in with Spotify (the host)
      spotifyId?: string;
      // Set when the host has connected their Slack account (userId is then their Slack id)
      slackLinked?: boolean;
    } & DefaultSession["user"];
  }
}

declare module "next-auth/jwt" {
  interface JWT {
    provider?: "spotify" | "slack";
    userId?: string;
    accessToken?: string;
    refreshToken?: string;
    accessTokenExpires?: number;
    spotifyId?: string;
    slackUserId?: string;
    slackName?: string;
    error?: string;
  }
}
