export const SHEETS_READ_SCOPE = "https://www.googleapis.com/auth/spreadsheets.readonly";
export const WORKBOOK_FILE_SCOPE = "https://www.googleapis.com/auth/drive.file";

type SheetsGrant = { accessToken: string; expiresAt: number; canEditWorkbook?: true; refreshToken?: string };
type SheetsSession = { sub?: string; sheetsGrant?: unknown } | null;
type TokenResponse = { access_token?: unknown; expires_in?: unknown; token_type?: unknown; scope?: unknown };

const workbookScopes = new Set(["openid", SHEETS_READ_SCOPE, WORKBOOK_FILE_SCOPE]);

function hasWorkbookScopes(scopes: Set<string>) {
  return scopes.has(SHEETS_READ_SCOPE) && scopes.has(WORKBOOK_FILE_SCOPE) &&
    [...scopes].every((scope) => workbookScopes.has(scope));
}

function parseScopes(scope: string | undefined) {
  return new Set(scope?.trim().split(/\s+/));
}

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
  refresh_token?: string;
}, now = Math.floor(Date.now() / 1000)): SheetsGrant | undefined {
  const scopes = parseScopes(account.scope);
  if (account.provider !== "google" || !scopes.has(SHEETS_READ_SCOPE)) {
    return undefined;
  }

  const grant = { accessToken: account.access_token, expiresAt: account.expires_at };
  if (!isCurrentGrant(grant, now)) return undefined;

  if (hasWorkbookScopes(scopes)) {
    const refreshToken = account.refresh_token;
    return typeof refreshToken === "string" && refreshToken
      ? { ...grant, canEditWorkbook: true, refreshToken }
      : { ...grant, canEditWorkbook: true };
  }
  return grant;
}

export function getGoogleSheetsAccessToken(
  token: SheetsSession,
  subject: string,
  now = Math.floor(Date.now() / 1000),
): string | undefined {
  if (token?.sub !== subject || !isCurrentGrant(token.sheetsGrant, now)) return undefined;
  return token.sheetsGrant.accessToken;
}

export function getGoogleWorkbookWriteToken(
  token: SheetsSession,
  subject: string,
  now = Math.floor(Date.now() / 1000),
): string | undefined {
  if (token?.sub !== subject || !isCurrentGrant(token.sheetsGrant, now) || token.sheetsGrant.canEditWorkbook !== true) {
    return undefined;
  }
  return token.sheetsGrant.accessToken;
}

export function getWorkbookRefreshToken(token: SheetsSession, subject: string) {
  if (token?.sub !== subject || !isCurrentGrant(token.sheetsGrant, 0) || !token.sheetsGrant.canEditWorkbook) return;
  const refreshToken = token.sheetsGrant.refreshToken;
  return typeof refreshToken === "string" && refreshToken ? refreshToken : undefined;
}

export function parseRefreshedGrant(result: TokenResponse, now: number) {
  if (typeof result.access_token !== "string" || !result.access_token ||
      typeof result.expires_in !== "number" || !Number.isSafeInteger(result.expires_in) || result.expires_in <= 0 ||
      typeof result.token_type !== "string" || result.token_type.toLowerCase() !== "bearer") return;
  if (result.scope !== undefined && (typeof result.scope !== "string" || !hasWorkbookScopes(parseScopes(result.scope)))) return;
  return { accessToken: result.access_token, expiresAt: now + result.expires_in };
}

export async function readRefreshedGrant(response: Response, now: number) {
  if (!response.ok) {
    // Google uses invalid_grant when the user's refresh token has expired or been revoked.
    if (response.status === 400 && (await response.json().catch(() => null))?.error === "invalid_grant") {
      return { kind: "denied" } as const;
    }
    return { kind: "unavailable" } as const;
  }

  const result = await response.json().catch(() => null) as TokenResponse | null;
  if (typeof result?.scope === "string" && !hasWorkbookScopes(parseScopes(result.scope))) {
    return { kind: "denied" } as const;
  }
  const grant = result && parseRefreshedGrant(result, now);
  return grant ? { kind: "granted", grant } as const : { kind: "unavailable" } as const;
}

export function resolveAuthRedirect(url: string, baseUrl: string): string {
  if (url.startsWith("/")) {
    return url.startsWith("//") || url.startsWith("/\\") ? baseUrl : `${baseUrl}${url}`;
  }
  try {
    const parsed = new URL(url);
    return parsed.origin === baseUrl ? parsed.href : baseUrl;
  } catch {
    return baseUrl;
  }
}
