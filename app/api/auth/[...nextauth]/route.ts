import NextAuth from "next-auth";
import SpotifyProvider from "next-auth/providers/spotify";
import SlackProvider from "next-auth/providers/slack";
import type { NextAuthOptions } from "next-auth";
import type { JWT } from "next-auth/jwt";

async function refreshAccessToken(token: JWT): Promise<JWT> {
  const res = await fetch("https://accounts.spotify.com/api/token", {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
      Authorization: `Basic ${Buffer.from(
        `${process.env.SPOTIFY_CLIENT_ID}:${process.env.SPOTIFY_CLIENT_SECRET}`
      ).toString("base64")}`,
    },
    body: new URLSearchParams({
      grant_type: "refresh_token",
      refresh_token: token.refreshToken as string,
    }),
  });

  const data = await res.json();

  if (!res.ok) {
    return { ...token, error: "RefreshAccessTokenError" };
  }

  return {
    ...token,
    accessToken: data.access_token,
    accessTokenExpires: Date.now() + data.expires_in * 1000,
    // Spotify sometimes rotates the refresh token, sometimes not
    refreshToken: data.refresh_token ?? token.refreshToken,
    error: undefined,
  };
}

export const authOptions: NextAuthOptions = {
  providers: [
    // The host (the speaker's Spotify account)
    SpotifyProvider({
      clientId: process.env.SPOTIFY_CLIENT_ID!,
      clientSecret: process.env.SPOTIFY_CLIENT_SECRET!,
      authorization: {
        params: {
          scope:
            "streaming user-read-email user-read-private user-modify-playback-state user-read-playback-state playlist-read-private playlist-read-collaborative",
        },
      },
    }),
    // Guests: verified through the company Slack workspace (the only way for guests to sign in)
    SlackProvider({
      clientId: process.env.SLACK_CLIENT_ID!,
      clientSecret: process.env.SLACK_CLIENT_SECRET!,
      authorization: {
        params: {
          scope: "openid profile email",
          ...(process.env.SLACK_TEAM_ID ? { team: process.env.SLACK_TEAM_ID } : {}),
        },
      },
    }),
  ],
  callbacks: {
    async signIn({ account, profile }) {
      // Only people in our own Slack workspace may sign in with Slack.
      if (account?.provider === "slack") {
        const team = process.env.SLACK_TEAM_ID;
        const p = profile as Record<string, unknown> | undefined;
        if (team && p?.["https://slack.com/team_id"] !== team) return false;
      }
      return true;
    },

    async jwt({ token, account, profile }) {
      if (account) {
        const p = (profile ?? {}) as Record<string, string | undefined>;

        if (account.provider === "spotify") {
          return {
            ...token,
            provider: "spotify",
            accessToken: account.access_token ?? "",
            refreshToken: account.refresh_token ?? "",
            accessTokenExpires: account.expires_at
              ? account.expires_at * 1000
              : Date.now() + 3600 * 1000,
            spotifyId: p.id,
            userId: `spotify:${p.id}`,
          };
        }

        if (account.provider === "slack") {
          // The same Slack user id the /jukebox command sees, so limits and timeouts follow the person.
          const slackId = p["https://slack.com/user_id"] ?? p.sub;
          return {
            ...token,
            provider: "slack",
            userId: `slack:${slackId}`,
            name: p.name ?? token.name,
            email: p.email ?? token.email,
          };
        }

        return token;
      }

      // Only the Spotify login has a token that expires and needs refreshing.
      if (token.provider !== "spotify") return token;
      if (Date.now() < (token.accessTokenExpires as number)) return token;
      return refreshAccessToken(token);
    },

    async session({ session, token }) {
      session.user.userId = token.userId;
      session.user.provider = token.provider;
      session.user.spotifyId = token.spotifyId;
      session.user.slackLinked = !!token.slackUserId;
      if (token.slackName) session.user.name = token.slackName;
      session.accessToken = token.accessToken;
      if (token.error) {
        session.error = token.error;
      }
      return session;
    },
  },
};

const handler = NextAuth(authOptions);
export { handler as GET, handler as POST };
