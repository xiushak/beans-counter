import "server-only";
import { workbookTabs, readSheetValues } from "../workbook/sheets";
import { checkingChoices, expenseLinkTitle, linkTab, parseLinks, schedulePostings } from "./subscriptions";
import { paymentMatcher } from "./matching";
import { samplePaycheck } from "./sample-paycheck";
import { chartToday } from "../charts/ranges";
import { readReportRanges } from "../sheets/client";
import { ACTIVITY_HEADERS, buildCashFlow, historicalCashFlow, CASH_RANGES, FORECAST_HEADERS } from "./cash-flow";
import { SCHEDULE_HEADERS } from "./data";

function sample(today: string) {
  const day = Date.parse(today) / 86_400_000 + 25_569;
  const history = Array.from({ length: 15 }, (_, index) => {
    const first = Date.UTC(2025, 8 + index, 1) / 86_400_000 + 25_569;
    if (first >= day - Number(today.slice(-2)) + 1) return [];
    return [
      [first + 4, "Sample paycheck", 3200, "Posted"],
      [first + 11, "Sample card payment", -460 - index * 10, "Posted"],
      [first + 20, "Sample savings transfer", -125, "Posted"],
    ];
  }).flat();
  return [
    [["Opening balance", "", "", "Balance as of"], ["", 2460, "", "", day - 1], [], FORECAST_HEADERS],
    [ACTIVITY_HEADERS, ...history,
      [day, "Sample savings transfer", -125, "Posted"],
      [day, "Venmo transfer", 85, "Posted"], [day + 2, "Card payment", -460, "Planned"]],
    [SCHEDULE_HEADERS,
      ["Rent", "Money out", 1550, "Monthly", day + 4, "Checking", "", true],
      samplePaycheck,
      ["Electricity", "Money out", 92, "Monthly", day + 12, "Checking", "", true]],
  ];
}

// Called only after owner validation. A missing planning tab must not break spending.
export async function loadCashFlow(month: string | undefined, accessToken?: string) {
  const today = chartToday();
  const source = process.env.BUDGET_DATA_SOURCE ?? (process.env.NODE_ENV === "production" ? "" : "fixture");
  const current = today.slice(0, 7);
  const selected = month ?? current;
  const historical = selected < current;
  try {
    const ranges = historical ? [CASH_RANGES[1]] : CASH_RANGES;
    const result = source === "sheets" && accessToken ? await readReportRanges(ranges, accessToken) : null;
    const data = source === "fixture" ? sample(today) : result?.ok ? result.ranges : null;
    if (!data || selected > current) return null;
    if (historical) return historicalCashFlow(data[source === "fixture" ? 1 : 0], selected, today);
    const access = { id: process.env.GOOGLE_SHEETS_SPREADSHEET_ID?.trim() ?? "", token: accessToken ?? "" };
    const tabs = result ? await workbookTabs(access) : [];
    const links = tabs.filter(t => t.title === linkTab.title || t.title === expenseLinkTitle);
    const rows = links.length ? await readSheetValues(access, links.map(t => "'" + t.title + "'!A1:C5001"), "FORMULA") : [];
    const transactions = checkingChoices(data[1].map(r => [...r]), today).transactions;
    const match = paymentMatcher({ transactions, links: rows.flatMap(r => parseLinks(r)) });
    const forecast = buildCashFlow(data, today, posted => schedulePostings(posted, transactions, match));
    return { monthStart: forecast.monthStart, through: today, actual: forecast.actual, forecast };
  } catch {
    // Keep private workbook details out of errors and logs.
  }
  return null;
}
