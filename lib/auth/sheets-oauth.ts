import "server-only";

import { createHash } from "node:crypto";
import { parseRefreshedGrant } from "./sheets-grant";

// The app has one owner. Keep at most one short-lived token per server instance.
let cached: (NonNullable<ReturnType<typeof parseRefreshedGrant>> & { key: string }) | undefined;
let inFlight: { key: string; request: Promise<string | undefined> } | undefined;

export async function refreshGoogleAccessToken(clientId: string, clientSecret: string, refreshToken: string) {
  const key = createHash("sha256").update(clientId).update("\0").update(refreshToken).digest("hex");
  if (cached?.key === key && cached.expiresAt > Math.floor(Date.now() / 1000) + 30) {
    return cached.accessToken;
  }
  if (inFlight?.key === key) return inFlight.request;

  const request = (async () => {
    try {
      const response = await fetch("https://oauth2.googleapis.com/token", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          client_id: clientId, client_secret: clientSecret, refresh_token: refreshToken, grant_type: "refresh_token",
        }),
        cache: "no-store",
        redirect: "error",
        signal: AbortSignal.timeout(6_000),
      });
      if (!response.ok) return;
      const grant = parseRefreshedGrant(await response.json(), Math.floor(Date.now() / 1000));
      if (!grant) return;
      cached = { key, ...grant };
      return grant.accessToken;
    } catch {
      return undefined;
    }
  })();
  inFlight = { key, request };
  try {
    return await request;
  } finally {
    if (inFlight?.request === request) inFlight = undefined;
  }
}
