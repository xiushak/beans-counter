import { chartToday } from "../charts/ranges";
import { comparisonDays } from "./comparison";
import { isIncome } from "../planning/checking-summary";
import { categoryMatcher, categoryName } from "./category-filters";
import { displayCard } from "../format";
import { isSheetErrorText } from "../sheets/cells";
import { grossReportEmailId } from "../transactions/deletion";
import { GROSS_REPORT_HEADER, NET_REPORT_HEADER, matchesGrossTransaction, matchesNetTransaction } from "../transactions/report-identity";
import { indexTransactionsById, parseTransactions, transactionTime, type ParsedTransaction } from "../transactions/data";
import { transactionFixture } from "../transactions/fixtures";
import { monthlyReportFixture } from "./fixtures";
import { isReportMonth, type CardSubtotal, type MonthlyReport, type ReportContribution } from "./types";

export const REPORT_RANGES = ["'Budget Data'!A5:G4000", "'Budget Data'!S5:AE4000"];
const SHEETS_UNIX_EPOCH = 25_569;
const MILLISECONDS_PER_DAY = 86_400_000;
const WORKBOOK_MONTH = new Intl.DateTimeFormat("en-US", {
  timeZone: "America/Los_Angeles",
  year: "numeric",
  month: "2-digit",
});

type SheetsRange = readonly (readonly unknown[])[];

function workbookMonth(now: Date, monthsAgo = 0): string {
  const parts = WORKBOOK_MONTH.formatToParts(now);
  const year = Number(parts.find((part) => part.type === "year")?.value);
  const month = Number(parts.find((part) => part.type === "month")?.value);
  return new Date(Date.UTC(year, month - 1 - monthsAgo, 1)).toISOString().slice(0, 7);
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
    if (cells.slice(0, header.length).every((value) => value == null || value === "")) return [];
    return [{ cells, date: reportDate(cells[0]), index }];
  });
}

function cellText(value: unknown): string {
  if (value == null) return "";
  if (typeof value !== "string" || isSheetErrorText(value)) {
    throw new Error("Invalid workbook text");
  }

  return value;
}

function optionalText(value: unknown): string | undefined {
  return typeof value === "string" && !isSheetErrorText(value) ? value.trim() || undefined : undefined;
}

function cardEnding(value: unknown): string {
  if (typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= 9_999) {
    return String(value).padStart(4, "0");
  }

  return cellText(value).trim().match(/\d{4}$/)?.[0] ?? "";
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

export function netCategory(row: ReportContribution): string {
  return categoryName(row);
}

export function categoryTotals(rows: readonly ReportContribution[]) {
  return breakdownTotals(rows, netCategory);
}

export function netCardTotals(rows: readonly ReportContribution[]) {
  return breakdownTotals(rows, reportCard);
}

function breakdownTotals(rows: readonly ReportContribution[], groupBy: (row: ReportContribution) => string) {
  const totals = new Map<string, { key: string; label: string; amountMinor: number }>();
  for (const row of rows) {
    const label = groupBy(row);
    totals.set(label, {
      key: label,
      label,
      amountMinor: sumMinor(totals.get(label)?.amountMinor ?? 0, row.amountMinor),
    });
  }
  return [...totals.values()].sort((a, b) => b.amountMinor - a.amountMinor || a.label.localeCompare(b.label));
}

export function reportCard(row: ReportContribution) {
  return row.cardLabel || "No card";
}

export function summarizeContributions(
  contributions: { gross: ReportContribution[]; net: ReportContribution[] },
  cards: string[] = [],
  categories: string[] = [],
  children: string[] = [],
) {
  const selectedCards = new Set(cards);
  const matchesCategory = categoryMatcher(categories, children);
  const matches = (row: ReportContribution) =>
    (!selectedCards.size || selectedCards.has(reportCard(row))) &&
    matchesCategory(row);
  const gross = contributions.gross.filter(matches);
  const net = contributions.net.filter(matches);
  const subtotals = new Map<string, CardSubtotal>();
  for (const row of gross) {
    const key = row.card ?? reportCard(row);
    subtotals.set(key, {
      key,
      label: reportCard(row),
      amountMinor: sumMinor(subtotals.get(key)?.amountMinor ?? 0, row.amountMinor),
    });
  }
  const total = (rows: ReportContribution[]) => rows.reduce((sum, row) => sumMinor(sum, row.amountMinor), 0);
  return {
    contributions: { gross, net },
    grossCardChargesMinor: total(gross),
    netBudgetSpendingMinor: total(net),
    grossByCard: [...subtotals.values()].sort((a, b) => b.amountMinor - a.amountMinor || a.label.localeCompare(b.label)),
  };
}

export function runningTotals(rows: Pick<ReportContribution, "date" | "amountMinor">[], month: string) {
  const [year, number] = month.split("-").map(Number);
  const days = new Date(Date.UTC(year, number, 0)).getUTCDate();
  const totals = Array<number>(days + 1).fill(0);
  for (const row of rows) {
    const day = Number(row.date.slice(-2));
    totals[day] = sumMinor(totals[day], row.amountMinor);
  }
  for (let day = 1; day <= days; day++) totals[day] = sumMinor(totals[day - 1], totals[day]);
  return totals;
}

function reportTransactionIndex(ranges: readonly SheetsRange[], source: MonthlyReport["source"]) {
  const canonical = ranges[2] ?? (source === "fixture" ? transactionFixture : undefined);
  if (!canonical) return new Map<string, ParsedTransaction | null>();
  try {
    return indexTransactionsById(parseTransactions(canonical), source === "fixture");
  } catch {
    // A malformed detail range does not make the financial report unavailable.
    return new Map<string, ParsedTransaction | null>();
  }
}

function optionalReportTime(value: unknown) {
  try {
    return transactionTime(value);
  } catch {
    return undefined;
  }
}

export function buildMonthlyReport(
  ranges: readonly SheetsRange[],
  requestedMonth?: string,
  now = new Date(),
  source: MonthlyReport["source"] = "fixture",
): MonthlyReport {
  const grossRows = readRows(ranges[0], GROSS_REPORT_HEADER);
  const netRows = readRows(ranges[1], NET_REPORT_HEADER);
  const transactions = reportTransactionIndex(ranges, source);
  const netRowsById = new Map<string, number>();
  for (const { cells } of netRows) {
    const id = cells[9];
    if (typeof id === "string") netRowsById.set(id, (netRowsById.get(id) ?? 0) + 1);
  }
  const dates = [...grossRows, ...netRows].map((row) => row.date);
  const availableMonths = [...new Set(dates.map((date) => date.slice(0, 7)))].sort().reverse();
  const latestClosedMonth = workbookMonth(now, 1);
  const month = requestedMonth ?? availableMonths.find((value) => value <= latestClosedMonth)
    ?? availableMonths[0] ?? latestClosedMonth;
  if (!isReportMonth(month)) throw new Error("Invalid report month");

  const grossStatusColumn = ranges[0]?.[0]?.[7];
  const hasGrossStatus = grossStatusColumn === "Status" || grossStatusColumn === "Alert status";
  const gross = grossRows.filter((row) => row.date.startsWith(month)).flatMap(({ cells, date, index }) => {
    const card = cellText(cells[2]).trim();
    const type = cellText(cells[5]).trim();
    if (type !== "Charge" || !card || card === "Venmo") return [];

    const amountMinor = amountInMinorUnits(cells[6]);
    const ending = cardEnding(cells[3]);
    const key = JSON.stringify([card, ending]);
    const cardLabel = displayCard(card, ending);
    const id = grossReportEmailId(cells, ranges[0]?.[0]);
    const candidate = id ? transactions.get(id) : undefined;
    const detail = candidate && matchesGrossTransaction(cells, candidate.cells) ? candidate.summary : undefined;
    return [{
      key: `gross-${index}`, date, card: key, cardLabel, label: cellText(cells[4]) || card, amountMinor, type,
      timeEt: detail?.timeEt ?? optionalReportTime(cells[1]),
      status: (hasGrossStatus ? optionalText(cells[7]) : undefined) ?? detail?.status,
      ...(detail ? { transactionKey: detail.key, category: detail.category, subcategory: detail.subcategory } : {}),
    }];
  });

  const contributions = (rows: typeof netRows) => rows.flatMap(({ cells, date, index }) => {
    // The sheet has already applied the refund rules and replaced any ready splits.
    const amountMinor = amountInMinorUnits(cells[12]);
    if (amountMinor === 0) return [];

    const card = cellText(cells[1]).trim();
    const id = cells[9];
    const candidate = typeof id === "string" ? transactions.get(id) : undefined;
    const detail = candidate && matchesNetTransaction(cells, candidate.cells, source === "fixture") ? candidate.summary : undefined;
    const category = cellText(cells[6]) || undefined;
    const subcategory = optionalText(cells[7]);
    // An exact full-amount source can supply missing display metadata. Keep allocation categories as authored.
    const isFullSource = detail && typeof id === "string" && netRowsById.get(id) === 1 &&
      cells[4] === candidate?.cells[6] && category?.trim() === detail.category;
    return [{
      key: `net-${index}`,
      date,
      label: cellText(cells[2]) || card || "Unlabeled transaction",
      card: card || undefined,
      cardLabel: card ? displayCard(card, detail?.cardEnding) : undefined,
      type: optionalText(cells[3]),
      status: optionalText(cells[5]),
      category,
      subcategory: subcategory || (isFullSource ? detail.subcategory : undefined),
      ...(detail ? { transactionKey: detail.key, timeEt: detail.timeEt } : {}),
      ...(typeof cells[13] === "string" && (cells[3] === "Withdrawal" || cells[3] === "Manual" || (cells[3] === "Credit" && /^(manual|bank)-/.test(String(cells[9])))) ? { transactionKey: cells[13] } : {}),
      amountMinor,
    }];
  });

  const [year, number] = month.split("-").map(Number);
  const prior = new Date(Date.UTC(year, number - 2, 1)).toISOString().slice(0, 7);
  const selectedRows = netRows.filter(row => row.date.startsWith(month));
  const net = contributions(selectedRows);
  const previousRows = netRows.filter(row => row.date.startsWith(prior));
  const previousSpending = previousRows.length
    ? previousRows.reduce((total, row) => sumMinor(total, amountInMinorUnits(row.cells[12])), 0) : undefined;
  const asOfDate = dates.filter((date) => date.startsWith(month)).sort().at(-1) ?? null;
  const newestFirst = (a: { date: string }, b: { date: string }) => b.date.localeCompare(a.date);

  const days = comparisonDays(month, chartToday(now));
  const inRange = (row: { date: string }) => Number(row.date.slice(-2)) <= days;
  function periodSummary(period: string, rows: typeof net) {
    return { month: period, rows: rows.sort(newestFirst), total: rows.reduce((sum, row) => sumMinor(sum, row.amountMinor), 0) };
  }

  // Test original rows first. A recorded zero is different from a period with no evidence.
  let comparison;
  if (selectedRows.some(inRange) && previousRows.some(inRange)) {
    try {
      comparison = {
        days,
        current: periodSummary(month, net.filter(inRange)),
        prior: periodSummary(prior, contributions(previousRows.filter(inRange))),
      };
    } catch {
      // Invalid display metadata on a prior row should not hide this month's ledger.
    }
  }
  return {
    status: asOfDate ? "ready" : "empty",
    month,
    availableMonths,
    previousSpending,
    comparison,
    currency: "USD",
    source,
    asOfDate,
    ...summarizeContributions({ gross: gross.sort(newestFirst), net: net.sort(newestFirst) }),
  };
}

export async function loadMonthlyReport(month?: string, accessToken?: string): Promise<MonthlyReport> {
  const now = new Date();
  const currentMonth = workbookMonth(now);
  const selectedMonth = month ?? currentMonth;
  const source = process.env.BUDGET_DATA_SOURCE
    ?? (process.env.NODE_ENV === "production" ? "" : "fixture");
  const unavailable = {
    status: "unavailable",
    month: isReportMonth(selectedMonth) ? selectedMonth : currentMonth,
    availableMonths: [],
    currency: "USD",
    source: source === "fixture" ? "fixture" : "sheets",
    reason: "configuration",
  } satisfies MonthlyReport;
  if (!isReportMonth(selectedMonth)) return unavailable;

  try {
    if (source === "fixture") return buildMonthlyReport(monthlyReportFixture, selectedMonth, now);
    if (source === "sheets" && accessToken) {
      const { readDeletionAwareReportRanges } = await import("../transactions/deletion-workbook");
      const result = await readDeletionAwareReportRanges(accessToken, REPORT_RANGES);
      if (!result.ok) {
        // Report only a fixed category. Google error payloads can include private request details.
        console.warn("[reports] Sheets read failed", result.reason);
        return { ...unavailable, reason: result.reason };
      }
      return buildMonthlyReport(result.ranges, selectedMonth, now, "sheets");
    }
  } catch {
    console.warn("[reports] Report data could not be read");
    return { ...unavailable, reason: "workbook-data" };
  }

  return unavailable;
}

export function runningSavings(rows: Pick<ReportContribution, "date" | "amountMinor">[], month: string,
  posted: readonly { day: string; name: string; amount: number; income?: boolean }[], today: string) {
  const income = posted.filter(event => event.amount > 0 && (event.income || isIncome(event.name)) && event.day.startsWith(month + "-"));
  if (!income.length) return [];
  const totals = runningTotals([
    ...rows.map(row => ({ date: row.date, amountMinor: -row.amountMinor })),
    ...income.map(event => ({ date: event.day, amountMinor: event.amount })),
  ], month);
  return today.startsWith(month + "-") ? totals.slice(0, Number(today.slice(-2)) + 1) : totals;
}
