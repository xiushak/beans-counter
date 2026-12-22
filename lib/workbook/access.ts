import "server-only";

import { getOwnerSheetsAccess } from "@/lib/auth/session";
import { classifySheetsFailure } from "@/lib/sheets/read-failure";

import type { WorkbookWriteAccess } from "./sheets";

export type { WorkbookWriteAccess } from "./sheets";
type WorkbookWriteAccessResult =
  | { kind: "granted"; access: WorkbookWriteAccess }
  | { kind: "denied" }
  | { kind: "unavailable" };

export async function checkWorkbookWriteAccess(owner: { subject: string }): Promise<WorkbookWriteAccessResult> {
  const id = process.env.GOOGLE_SHEETS_SPREADSHEET_ID?.trim();
  if (!id || !/^[A-Za-z0-9_-]+$/.test(id)) return { kind: "denied" };

  const grant = await getOwnerSheetsAccess(owner, "write");
  if (grant.kind !== "granted") return grant;
  const { accessToken: token } = grant;

  try {
    const url = new URL("https://www.googleapis.com/drive/v3/files/" + encodeURIComponent(id));
    url.searchParams.set("fields", "id,mimeType,isAppAuthorized,capabilities(canEdit)");
    const response = await fetch(url, {
      headers: { Authorization: "Bearer " + token },
      cache: "no-store",
      signal: AbortSignal.timeout(8_000),
    });
    if (!response.ok) {
      const reason = await classifySheetsFailure(response);
      return reason === "sheets-reconnect" || reason === "workbook-access"
        ? { kind: "denied" } : { kind: "unavailable" };
    }
    const file = await response.json();
    if (typeof file?.id !== "string" || typeof file?.mimeType !== "string") return { kind: "unavailable" };
    return file.id === id && file.mimeType === "application/vnd.google-apps.spreadsheet" &&
      file.isAppAuthorized === true && file.capabilities?.canEdit === true
      ? { kind: "granted", access: { id, token, actor: owner.subject } } : { kind: "denied" };
  } catch {
    return { kind: "unavailable" };
  }
}

export async function getWorkbookWriteAccess(owner: { subject: string }): Promise<WorkbookWriteAccess | null> {
  const result = await checkWorkbookWriteAccess(owner);
  return result.kind === "granted" ? result.access : null;
}
