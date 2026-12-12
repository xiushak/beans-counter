export const SHEETS_READ_SCOPE = "https://www.googleapis.com/auth/spreadsheets.readonly";
export const WORKBOOK_FILE_SCOPE = "https://www.googleapis.com/auth/drive.file";

type SheetsGrant = { accessToken: string; expiresAt: number; canEditWorkbook?: true };

export function usesLiveSheets() {
  return process.env.BUDGET_DATA_SOURCE === "sheets" && process.env.VERCEL_ENV !== "preview";
}

function isCurrentGrant(value: unknown, now: number): value is SheetsGrant {
  if (typeof value !== "object" || value === null) return false;
  const grant = value as Partial<SheetsGrant>;
  return typeof grant.accessToken === "string" &&
    grant.accessToken.length > 0 &&
    typeof grant.expiresAt === "number" &&
    Number.isSafeInteger(grant.expiresAt) &&
    grant.expiresAt > now;
}

export function getGoogleSheetsGrant(account: {
  provider: string;
  scope?: string;
  access_token?: string;
  expires_at?: number;
}, now = Math.floor(Date.now() / 1000)): SheetsGrant | undefined {
  const scopes = new Set(account.scope?.split(/\s+/));
  if (account.provider !== "google" || !scopes.has(SHEETS_READ_SCOPE)) {
    return undefined;
  }

  const grant = { accessToken: account.access_token, expiresAt: account.expires_at };
  if (!isCurrentGrant(grant, now)) return undefined;

  // Only grants without account-wide write scopes can edit the workbook.
  if (scopes.has(WORKBOOK_FILE_SCOPE) &&
      !scopes.has("https://www.googleapis.com/auth/spreadsheets") &&
      !scopes.has("https://www.googleapis.com/auth/drive")) {
    return { ...grant, canEditWorkbook: true };
  }
  return grant;
}

export function getGoogleSheetsAccessToken(
  token: { sub?: string; sheetsGrant?: unknown } | null,
  subject: string,
  now = Math.floor(Date.now() / 1000),
): string | undefined {
  if (token?.sub !== subject || !isCurrentGrant(token.sheetsGrant, now)) return undefined;
  return token.sheetsGrant.accessToken;
}

export function getGoogleWorkbookWriteToken(
  token: { sub?: string; sheetsGrant?: unknown } | null,
  subject: string,
  now = Math.floor(Date.now() / 1000),
): string | undefined {
  if (token?.sub !== subject || !isCurrentGrant(token.sheetsGrant, now) || token.sheetsGrant.canEditWorkbook !== true) {
    return undefined;
  }
  return token.sheetsGrant.accessToken;
}
