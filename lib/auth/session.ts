import "server-only";
import { headers } from "next/headers";
import { connection } from "next/server";
import { getToken } from "next-auth/jwt";
import { auth, getOwnerAuthConfig } from "./config";
import { getGoogleWorkbookWriteToken, getGoogleSheetsAccessToken, usesLiveSheets } from "./sheets-grant";

export async function getOwnerSession(): Promise<{ subject: string } | null> {
  await connection();

  const config = getOwnerAuthConfig();
  if (!config) return null;

  const session = await auth();
  return session?.user?.id === config.subject ? { subject: config.subject } : null;
}

export async function getOwnerSheetsAccessToken(owner: { subject: string }, access: "read" | "write" = "read") {
  const config = getOwnerAuthConfig();
  if (!usesLiveSheets() || !config || owner.subject !== config.subject) return undefined;

  const cookie = (await headers()).get("cookie") ?? "";
  const token = await getToken({
    req: { headers: new Headers({ cookie }) },
    secret: config.secret,
    secureCookie: config.secure,
  });
  return access === "write"
    ? getGoogleWorkbookWriteToken(token, owner.subject)
    : getGoogleSheetsAccessToken(token, owner.subject);
}
