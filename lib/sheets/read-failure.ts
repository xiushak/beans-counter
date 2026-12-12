import type { ReportUnavailableReason } from "../reports/types";

type GoogleApiError = {
  error?: {
    details?: unknown;
    errors?: unknown;
  };
};

function reasons(entries: unknown): unknown[] {
  if (!Array.isArray(entries)) return [];
  return entries.map((entry) =>
    typeof entry === "object" && entry !== null ? entry.reason : undefined,
  );
}

export async function classifySheetsFailure(response: Response): Promise<ReportUnavailableReason> {
  if (response.status === 401) return "sheets-reconnect";
  if (response.status === 404) return "workbook-access";
  if (response.status === 400) return "workbook-data";
  if (response.status !== 403) return "upstream";

  const body = await response.json().catch(() => null) as GoogleApiError | null;
  const codes = new Set([...reasons(body?.error?.details), ...reasons(body?.error?.errors)]);
  if (codes.has("SERVICE_DISABLED") || codes.has("accessNotConfigured")) return "sheets-api-disabled";
  if (codes.has("ACCESS_TOKEN_SCOPE_INSUFFICIENT") || codes.has("insufficientPermissions")) {
    return "sheets-reconnect";
  }
  if (codes.has("RATE_LIMIT_EXCEEDED") || codes.has("rateLimitExceeded") || codes.has("userRateLimitExceeded")) {
    return "upstream";
  }
  return "workbook-access";
}
