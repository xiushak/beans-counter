import { monthlyReportFixture } from "./fixtures";
import { isReportMonth, type CardSubtotal, type MonthlyReport } from "./types";

export const REPORT_RANGES = ["'Budget Data'!A5:G4000", "'Budget Data'!S5:AE4000"];
const GROSS_HEADER = ["Date", "Time", "Card", "Ending", "Merchant", "Type", "Amount"];
const NET_HEADER = [
  "Date", "Card", "Merchant", "Type", "Amount", "Status", "Category",
  "Subcategory", "Tags", "Transaction ID", "Monthly row URL", "Gmail URL", "Budget spending",
];
const SHEETS_UNIX_EPOCH = 25_569;
const MILLISECONDS_PER_DAY = 86_400_000;
const SHEET_ERRORS = new Set(["#REF!", "#N/A", "#DIV/0!", "#VALUE!", "#NAME?", "#NUM!", "#NULL!", "#ERROR!"]);
const WORKBOOK_MONTH = new Intl.DateTimeFormat("en-US", {
  timeZone: "America/Los_Angeles",
  year: "numeric",
  month: "2-digit",
});

type SheetsRange = readonly (readonly unknown[])[];

function priorWorkbookMonth(now: Date): string {
  const parts = WORKBOOK_MONTH.formatToParts(now);
  const year = Number(parts.find((part) => part.type === "year")?.value);
  const month = Number(parts.find((part) => part.type === "month")?.value);
  return new Date(Date.UTC(year, month - 2, 1)).toISOString().slice(0, 7);
}

function reportDate(value: unknown): string {
  if (typeof value !== "number" || !Number.isInteger(value) || value <= 0 || value > 2_958_465) {
    throw new Error("Invalid workbook date");
  }

  return new Date((value - SHEETS_UNIX_EPOCH) * MILLISECONDS_PER_DAY).toISOString().slice(0, 10);
}

function readRows(range: SheetsRange | undefined, header: readonly string[]) {
  if (!range || !header.every((name, index) => range[0]?.[index] === name)) {
    throw new Error("Unexpected workbook report columns");
  }

  return range.slice(1).flatMap((cells, index) => {
    if (cells.every((value) => value == null || value === "")) return [];
    return [{ cells, date: reportDate(cells[0]), index }];
  });
}

function cellText(value: unknown): string {
  if (value == null) return "";
  if (typeof value !== "string" || SHEET_ERRORS.has(value.trim())) {
    throw new Error("Invalid workbook text");
  }

  return value;
}

function cardEnding(value: unknown): string {
  if (typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= 9_999) {
    return String(value).padStart(4, "0");
  }

  return cellText(value).match(/\d{4}$/)?.[0] ?? "";
}

function amountInMinorUnits(value: unknown): number {
  if (typeof value !== "number") throw new Error("Missing or invalid workbook amount");

  const scaled = value * 100;
  const cents = Math.round(scaled);
  const tolerance = Math.max(1e-8, Math.abs(scaled) * Number.EPSILON);
  if (!Number.isSafeInteger(cents) || Math.abs(scaled - cents) > tolerance) {
    throw new Error("Invalid workbook amount precision");
  }

  return cents === 0 ? 0 : cents;
}

function sumMinor(total: number, amount: number): number {
  const sum = total + amount;
  if (!Number.isSafeInteger(sum)) throw new Error("Workbook total exceeds safe precision");
  return sum;
}

export function buildMonthlyReport(
  ranges: readonly SheetsRange[],
  requestedMonth?: string,
  now = new Date(),
  source: MonthlyReport["source"] = "fixture",
): MonthlyReport {
  const grossRows = readRows(ranges[0], GROSS_HEADER);
  const netRows = readRows(ranges[1], NET_HEADER);
  const dates = [...grossRows, ...netRows].map((row) => row.date);
  const availableMonths = [...new Set(dates.map((date) => date.slice(0, 7)))].sort().reverse();
  const latestClosedMonth = priorWorkbookMonth(now);
  const month = requestedMonth ?? availableMonths.find((value) => value <= latestClosedMonth)
    ?? availableMonths[0] ?? latestClosedMonth;
  if (!isReportMonth(month)) throw new Error("Invalid report month");

  const subtotals = new Map<string, CardSubtotal>();
  const gross = grossRows.filter((row) => row.date.startsWith(month)).flatMap(({ cells, date, index }) => {
    const card = cellText(cells[2]);
    const type = cellText(cells[5]);
    if (type !== "Charge" || !card || card === "Venmo") return [];

    const amountMinor = amountInMinorUnits(cells[6]);
    const ending = cardEnding(cells[3]);
    const key = JSON.stringify([card, ending]);
    const subtotal = subtotals.get(key);
    subtotals.set(key, {
      key,
      label: ending ? `${card} ending in ${ending}` : card,
      amountMinor: sumMinor(subtotal?.amountMinor ?? 0, amountMinor),
    });

    return [{ key: `gross-${index}`, date, card: key, label: cellText(cells[4]) || card, amountMinor }];
  });

  const net = netRows.filter((row) => row.date.startsWith(month)).flatMap(({ cells, date, index }) => {
    // The sheet has already applied the refund rules and replaced any ready splits.
    const amountMinor = amountInMinorUnits(cells[12]);
    if (amountMinor === 0) return [];

    return [{
      key: `net-${index}`,
      date,
      label: cellText(cells[2]) || cellText(cells[1]) || "Unlabeled transaction",
      card: cellText(cells[1]) || undefined,
      category: cellText(cells[6]) || undefined,
      amountMinor,
    }];
  });

  const asOfDate = dates.filter((date) => date.startsWith(month)).sort().at(-1) ?? null;
  const newestFirst = (a: { date: string }, b: { date: string }) => b.date.localeCompare(a.date);

  return {
    status: asOfDate ? "ready" : "empty",
    month,
    availableMonths,
    currency: "USD",
    source,
    asOfDate,
    grossCardChargesMinor: gross.reduce((total, row) => sumMinor(total, row.amountMinor), 0),
    netBudgetSpendingMinor: net.reduce((total, row) => sumMinor(total, row.amountMinor), 0),
    grossByCard: [...subtotals.values()].sort((a, b) => b.amountMinor - a.amountMinor || a.label.localeCompare(b.label)),
    contributions: { gross: gross.sort(newestFirst), net: net.sort(newestFirst) },
  };
}

export async function loadMonthlyReport(month?: string, accessToken?: string): Promise<MonthlyReport> {
  const now = new Date();
  const source = process.env.BUDGET_DATA_SOURCE
    ?? (process.env.NODE_ENV === "production" ? "" : "fixture");
  const unavailable = {
    status: "unavailable",
    month: month && isReportMonth(month) ? month : priorWorkbookMonth(now),
    availableMonths: [],
    currency: "USD",
    source: source === "fixture" ? "fixture" : "sheets",
    reason: "configuration",
  } satisfies MonthlyReport;
  if (month !== undefined && !isReportMonth(month)) return unavailable;

  try {
    if (source === "fixture") return buildMonthlyReport(monthlyReportFixture, month, now);
    if (source === "sheets" && accessToken) {
      const { readReportRanges } = await import("../sheets/client");
      const result = await readReportRanges(REPORT_RANGES, accessToken);
      if (!result.ok) {
        // Report only a fixed category. Google error payloads can include private request details.
        console.warn("[reports] Sheets read failed", result.reason);
        return { ...unavailable, reason: result.reason };
      }
      return buildMonthlyReport(result.ranges, month, now, "sheets");
    }
  } catch {
    console.warn("[reports] Report data could not be read");
    return { ...unavailable, reason: "workbook-data" };
  }

  return unavailable;
}
