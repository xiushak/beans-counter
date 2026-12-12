import "server-only";

import { getOwnerSheetsAccessToken } from "@/lib/auth/session";

export async function getWorkbookWriteAccess(owner: { subject: string }) {
  const id = process.env.GOOGLE_SHEETS_SPREADSHEET_ID?.trim();
  if (!id || !/^[A-Za-z0-9_-]+$/.test(id)) return null;

  const token = await getOwnerSheetsAccessToken(owner, "write");
  if (!token) return null;

  try {
    const url = new URL("https://www.googleapis.com/drive/v3/files/" + encodeURIComponent(id));
    url.searchParams.set("fields", "id,mimeType,isAppAuthorized,capabilities(canEdit)");
    const response = await fetch(url, {
      headers: { Authorization: "Bearer " + token },
      cache: "no-store",
      signal: AbortSignal.timeout(8_000),
    });
    if (!response.ok) return null;
    const file = await response.json();
    return file.id === id && file.mimeType === "application/vnd.google-apps.spreadsheet" &&
      file.isAppAuthorized === true && file.capabilities?.canEdit === true
      ? { id, token, actor: owner.subject } : null;
  } catch {
    return null;
  }
}

export type WorkbookWriteAccess = NonNullable<Awaited<ReturnType<typeof getWorkbookWriteAccess>>>;
