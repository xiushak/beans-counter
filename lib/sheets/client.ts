import "server-only";
import { JWT } from "google-auth-library";

const READ_ONLY_SCOPE = "https://www.googleapis.com/auth/spreadsheets.readonly";
type RangeMatrix = readonly (readonly unknown[])[];

let serviceAccount: JWT | undefined;

function getServiceAccount(): JWT {
  if (serviceAccount) return serviceAccount;

  const value = process.env.GOOGLE_SHEETS_CREDENTIALS_JSON;
  const credentials: {
    type?: unknown;
    client_email?: unknown;
    private_key?: unknown;
  } = value ? JSON.parse(value) : {};

  if (
    credentials?.type !== "service_account" ||
    typeof credentials.client_email !== "string" || !credentials.client_email ||
    typeof credentials.private_key !== "string" || !credentials.private_key
  ) {
    throw new Error("The Sheets Viewer credentials are unavailable.");
  }

  serviceAccount = new JWT({
    email: credentials.client_email,
    key: credentials.private_key,
    scopes: [READ_ONLY_SCOPE],
  });
  return serviceAccount;
}

export async function readReportRanges(ranges: readonly string[]): Promise<readonly RangeMatrix[]> {
  if (ranges.length === 0) return [];

  const spreadsheetId = process.env.GOOGLE_SHEETS_SPREADSHEET_ID?.trim();
  if (!spreadsheetId || process.env.VERCEL_ENV === "preview") {
    throw new Error("The Sheets report source is unavailable.");
  }

  try {
    const { token } = await getServiceAccount().getAccessToken();
    if (!token) throw new Error("The Sheets access token is unavailable.");

    const url = new URL(`https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}/values:batchGet`);
    url.searchParams.set("majorDimension", "ROWS");
    url.searchParams.set("valueRenderOption", "UNFORMATTED_VALUE");
    url.searchParams.set("dateTimeRenderOption", "SERIAL_NUMBER");
    for (const range of ranges) url.searchParams.append("ranges", range);

    const response = await fetch(url, {
      headers: { Authorization: `Bearer ${token}` },
      cache: "no-store",
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) throw new Error("The Sheets request failed.");

    const result = await response.json() as { valueRanges?: { values?: RangeMatrix }[] };
    if (!Array.isArray(result.valueRanges) || result.valueRanges.length !== ranges.length) {
      throw new Error("The Sheets response did not include all requested ranges.");
    }

    return result.valueRanges.map((range) => {
      const rows = range.values ?? [];
      if (!Array.isArray(rows) || !rows.every(Array.isArray)) {
        throw new Error("The Sheets range is invalid.");
      }
      return rows;
    });
  } catch {
    // Google errors can carry request headers, credentials or private workbook metadata.
    throw new Error("The Sheets report source is unavailable.");
  }
}
