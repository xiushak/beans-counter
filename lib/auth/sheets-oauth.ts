import "server-only";

import { createHash } from "node:crypto";
import { readRefreshedGrant } from "./sheets-grant";

export type GoogleAccess = { kind: "granted"; accessToken: string } | { kind: "denied" } | { kind: "unavailable" };

// The app has one owner. Keep at most one short-lived token per server instance.
let cached: { key: string; accessToken: string; expiresAt: number } | undefined;
let inFlight: { id: symbol; key: string; request: Promise<GoogleAccess> } | undefined;
let generation = 0;

export function clearCachedGoogleAccessToken() {
  generation++;
  cached = undefined;
  inFlight = undefined;
}

export async function refreshGoogleAccessToken(clientId: string, clientSecret: string, refreshToken: string): Promise<GoogleAccess> {
  const key = createHash("sha256").update(clientId).update("\0").update(refreshToken).digest("hex");
  if (cached?.key === key && cached.expiresAt > Math.floor(Date.now() / 1000) + 30) {
    return { kind: "granted", accessToken: cached.accessToken };
  }
  if (inFlight?.key === key) return inFlight.request;

  const id = Symbol();
  const requestGeneration = generation;
  const request = (async (): Promise<GoogleAccess> => {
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
      const result = await readRefreshedGrant(response, Math.floor(Date.now() / 1000));
      if (result.kind !== "granted") return result;
      if (generation === requestGeneration && inFlight?.id === id) {
        cached = { key, ...result.grant };
      }
      return { kind: "granted", accessToken: result.grant.accessToken };
    } catch {
      return { kind: "unavailable" };
    }
  })();
  inFlight = { id, key, request };
  try {
    return await request;
  } finally {
    if (inFlight?.id === id) inFlight = undefined;
  }
}
