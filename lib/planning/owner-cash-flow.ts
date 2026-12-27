import "server-only";
import { chartToday } from "../charts/ranges";
import { readReportRanges } from "../sheets/client";
import { ACTIVITY_HEADERS, buildCashFlow, historicalCashFlow, CASH_RANGES, FORECAST_HEADERS } from "./cash-flow";
import { SCHEDULE_HEADERS } from "./data";

function sample(today: string) {
  const day = Date.parse(today) / 86_400_000 + 25_569;
  return [
    [["Opening balance", "", "", "Balance as of"], ["", 2460, "", "", day - 1], [], FORECAST_HEADERS],
    [ACTIVITY_HEADERS,
      // Match the November 2026 spending fixture without leaking samples into Sheets mode.
      [Date.UTC(2026, 10, 5) / 86_400_000 + 25_569, "Sample paycheck", 2100, "Posted"],
      [Date.UTC(2026, 10, 12) / 86_400_000 + 25_569, "Sample card payment", -460, "Posted"],
      [day, "Venmo transfer", 85, "Posted"], [day + 2, "Card payment", -460, "Planned"]],
    [SCHEDULE_HEADERS,
      ["Rent", "Money out", 1550, "Monthly", day + 4, "Checking", "", true],
      ["Paycheck", "Money in", 2100, "Every 2 weeks", day + 7, "Checking", "", true],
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
    const forecast = buildCashFlow(data, today);
    return { monthStart: forecast.monthStart, through: today, actual: forecast.actual, forecast };
  } catch {
    // Keep private workbook details out of errors and logs.
  }
  return null;
}
