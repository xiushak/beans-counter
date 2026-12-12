export const SHEETS_READ_SCOPE = "https://www.googleapis.com/auth/spreadsheets.readonly";

type SheetsGrant = { accessToken: string; expiresAt: number };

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
  if (account.provider !== "google" || !account.scope?.split(/\s+/).includes(SHEETS_READ_SCOPE)) {
    return undefined;
  }

  const grant = { accessToken: account.access_token, expiresAt: account.expires_at };
  return isCurrentGrant(grant, now) ? grant : undefined;
}

export function getGoogleSheetsAccessToken(
  token: { sub?: string; sheetsGrant?: unknown } | null,
  subject: string,
  now = Math.floor(Date.now() / 1000),
): string | undefined {
  if (token?.sub !== subject || !isCurrentGrant(token.sheetsGrant, now)) return undefined;
  return token.sheetsGrant.accessToken;
}
