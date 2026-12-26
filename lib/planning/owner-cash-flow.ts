import "server-only";
import { chartToday } from "../charts/ranges";
import { readReportRanges } from "../sheets/client";
import { ACTIVITY_HEADERS, buildCashFlow, CASH_RANGES, FORECAST_HEADERS } from "./cash-flow";
import { SCHEDULE_HEADERS } from "./data";

function sample(today: string) {
  const day = Date.parse(today) / 86_400_000 + 25_569;
  return [
    [["Opening balance", "", "", "Balance as of"], ["", 2460, "", "", day - 1], [], FORECAST_HEADERS],
    [ACTIVITY_HEADERS, [day, "Venmo transfer", 85, "Posted"], [day + 2, "Card payment", -460, "Planned"]],
    [SCHEDULE_HEADERS,
      ["Rent", "Money out", 1550, "Monthly", day + 4, "Checking", "", true],
      ["Paycheck", "Money in", 2100, "Every 2 weeks", day + 7, "Checking", "", true],
      ["Electricity", "Money out", 92, "Monthly", day + 12, "Checking", "", true]],
  ];
}

// Called only after owner validation. A missing planning tab must not break spending.
export async function loadCashFlow(accessToken?: string) {
  const today = chartToday();
  const source = process.env.BUDGET_DATA_SOURCE ?? (process.env.NODE_ENV === "production" ? "" : "fixture");
  try {
    if (source === "fixture") return buildCashFlow(sample(today), today);
    if (source === "sheets" && accessToken) {
      const result = await readReportRanges(CASH_RANGES, accessToken);
      if (result.ok) return buildCashFlow(result.ranges, today);
    }
  } catch {
    // Keep private workbook details out of errors and logs.
  }
  return null;
}
