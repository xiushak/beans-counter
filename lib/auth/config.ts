import "server-only";
import NextAuth, { AuthError } from "next-auth";
import Google from "next-auth/providers/google";
import { getGoogleSheetsGrant, resolveAuthRedirect, SHEETS_READ_SCOPE, usesLiveSheets } from "./sheets-grant";
import { clearCachedGoogleAccessToken } from "./sheets-oauth";

export function getOwnerAuthConfig() {
  const subject = process.env.OWNER_GOOGLE_SUB?.trim();
  const clientId = process.env.AUTH_GOOGLE_ID?.trim();
  const clientSecret = process.env.AUTH_GOOGLE_SECRET?.trim();
  const secret = process.env.AUTH_SECRET;
  const origin = process.env.AUTH_URL;

  if (!subject || !clientId || !clientSecret || !secret || secret.length < 32 || !origin) {
    return null;
  }

  try {
    const url = new URL(origin);
    const local = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);

    if (
      (url.protocol !== "https:" && !(local && url.protocol === "http:")) ||
      url.username || url.password || url.pathname !== "/" || url.search || url.hash
    ) {
      return null;
    }

    return { subject, clientId, clientSecret, secret, origin: url.origin, secure: url.protocol === "https:" };
  } catch {
    return null;
  }
}

export const { auth, handlers, signIn, signOut } = NextAuth(() => {
  const config = getOwnerAuthConfig();

  return {
    providers: config ? [Google({
      clientId: config.clientId,
      clientSecret: config.clientSecret,
      checks: ["pkce", "state", "nonce"],
      authorization: {
        params: {
          scope: usesLiveSheets() ? "openid " + SHEETS_READ_SCOPE : "openid",
          prompt: "select_account",
          access_type: usesLiveSheets() ? "offline" : "online",
          include_granted_scopes: usesLiveSheets() ? "true" : "false",
        },
      },
    })] : [],
    secret: config?.secret,
    useSecureCookies: config?.secure,
    session: { strategy: "jwt", maxAge: 60 * 60 * 8 },
    logger: {
      error(error) {
        // The default logger can include decoded session claims.
        console.error("[auth]", error instanceof AuthError ? error.type : "Unexpected authentication error");
      },
    },
    pages: { signIn: "/sign-in", error: "/sign-in" },
    events: {
      signOut() {
        clearCachedGoogleAccessToken();
      },
    },
    callbacks: {
      redirect({ url, baseUrl }) {
        return resolveAuthRedirect(url, baseUrl);
      },
      signIn({ account, profile }) {
        return Boolean(config && account?.provider === "google" && profile?.sub === config.subject);
      },
      jwt({ token, account, profile }) {
        const subject = account ? profile?.sub : token.sub;
        if (!config || subject !== config.subject) return null;
        if (!usesLiveSheets()) return { sub: subject };

        // Auth.js encrypts the grant in the session cookie. The public session exposes only identity.
        if (account) return { sub: subject, sheetsGrant: getGoogleSheetsGrant(account) };
        return { sub: subject, sheetsGrant: token.sheetsGrant };
      },
      session({ session, token }) {
        return { user: { id: token.sub }, expires: session.expires };
      },
    },
  };
});
