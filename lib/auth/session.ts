import "server-only";
import { headers } from "next/headers";
import { connection } from "next/server";
import { getToken } from "next-auth/jwt";
import { auth, getOwnerAuthConfig } from "./config";
import { getGoogleWorkbookWriteToken, getGoogleSheetsAccessToken, getWorkbookRefreshToken, usesLiveSheets } from "./sheets-grant";
import { refreshGoogleAccessToken } from "./sheets-oauth";

export async function getOwnerSession(): Promise<{ subject: string } | null> {
  await connection();

  const config = getOwnerAuthConfig();
  if (!config) return null;

  const session = await auth();
  return session?.user?.id === config.subject ? { subject: config.subject } : null;
}

async function getOwnerSheetsSession(owner: { subject: string }) {
  const config = getOwnerAuthConfig();
  if (!usesLiveSheets() || !config || owner.subject !== config.subject) return;

  const cookie = (await headers()).get("cookie") ?? "";
  const token = await getToken({
    req: { headers: new Headers({ cookie }) },
    secret: config.secret,
    secureCookie: config.secure,
  });
  return { config, token };
}

export async function ownerHasRenewableWorkbookGrant(owner: { subject: string }) {
  const session = await getOwnerSheetsSession(owner);
  return Boolean(session && getWorkbookRefreshToken(session.token, owner.subject));
}

export async function getOwnerSheetsAccessToken(owner: { subject: string }, access: "read" | "write" = "read") {
  const session = await getOwnerSheetsSession(owner);
  if (!session) return;
  const { config, token } = session;
  const readToken = access === "write" ? getGoogleWorkbookWriteToken : getGoogleSheetsAccessToken;
  const now = Math.floor(Date.now() / 1000);
  const current = readToken(token, owner.subject, now + 30);
  if (current) return current;

  const refreshToken = getWorkbookRefreshToken(token, owner.subject);
  if (refreshToken) {
    const refreshed = await refreshGoogleAccessToken(config.clientId, config.clientSecret, refreshToken);
    if (refreshed) return refreshed;
  }
  return readToken(token, owner.subject);
}
