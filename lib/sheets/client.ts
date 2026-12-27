import "server-only";
import type { ReportUnavailableReason } from "../reports/types";
import { classifySheetsFailure } from "./read-failure";

type RangeMatrix = readonly (readonly unknown[])[];
type RangeResult =
  | { ok: true; ranges: readonly RangeMatrix[] }
  | { ok: false; reason: ReportUnavailableReason };

export async function readReportRanges(
  ranges: readonly string[],
  accessToken: string,
): Promise<RangeResult> {
  if (ranges.length === 0) return { ok: true, ranges: [] };

  const spreadsheetId = process.env.GOOGLE_SHEETS_SPREADSHEET_ID?.trim();
  if (!spreadsheetId || !/^[A-Za-z0-9_-]+$/.test(spreadsheetId) || !accessToken || process.env.VERCEL_ENV === "preview") {
    return { ok: false, reason: "configuration" };
  }

  try {
    const url = new URL(`https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}/values:batchGet`);
    url.searchParams.set("majorDimension", "ROWS");
    url.searchParams.set("valueRenderOption", "UNFORMATTED_VALUE");
    url.searchParams.set("dateTimeRenderOption", "SERIAL_NUMBER");
    for (const range of ranges) url.searchParams.append("ranges", range);

    const response = await fetch(url, {
      headers: { Authorization: "Bearer " + accessToken },
      cache: "no-store",
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) return { ok: false, reason: await classifySheetsFailure(response) };

    const result = await response.json() as { valueRanges?: { values?: RangeMatrix }[] };
    if (!Array.isArray(result.valueRanges) || result.valueRanges.length !== ranges.length) {
      return { ok: false, reason: "workbook-data" };
    }

    const rows = result.valueRanges.map((range) => range?.values ?? []);
    if (!rows.every((range) => Array.isArray(range) && range.every(Array.isArray))) {
      return { ok: false, reason: "workbook-data" };
    }
    return { ok: true, ranges: rows };
  } catch {
    // Google errors can carry request headers, credentials or private workbook metadata.
    return { ok: false, reason: "upstream" };
  }
}
