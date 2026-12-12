import { buildMonthlyReport } from "../reports/monthly";
import type { MonthlyReport, ReportContribution } from "../reports/types";
import { addMinor, type ChartDataset } from "./series";

type Range = readonly (readonly unknown[])[];
type DailyTotals = {
  gross: number | null;
  net: number | null;
  categories: Map<string, number>;
};

export function buildChartDataset(ranges: readonly Range[], now: Date, source: MonthlyReport["source"]): ChartDataset {
  const first = buildMonthlyReport(ranges, undefined, now, source);
  const days = new Map<string, DailyTotals>();
  const names = new Set<string>();

  function addContribution(row: ReportContribution, metric: "gross" | "net") {
    const day = days.get(row.date) ?? { gross: null, net: null, categories: new Map<string, number>() };
    day[metric] = addMinor(day[metric], row.amountMinor);
    const category = row.category?.trim();
    if (metric === "net" && category) {
      names.add(category);
      day.categories.set(category, addMinor(day.categories.get(category) ?? null, row.amountMinor));
    }
    days.set(row.date, day);
  }

  for (const month of first.availableMonths) {
    const report = month === first.month ? first : buildMonthlyReport(ranges, month, now, source);
    if (report.status === "unavailable") throw new Error("Monthly report unavailable");
    report.contributions.gross.forEach((row) => addContribution(row, "gross"));
    report.contributions.net.forEach((row) => addContribution(row, "net"));
  }

  return {
    month: first.month,
    days: Array.from(days, ([date, day]) => ({
      date,
      gross: day.gross,
      net: day.net,
      categories: Array.from(day.categories, ([name, amountMinor]) => ({ name, amountMinor })),
    })).sort((a, b) => a.date.localeCompare(b.date)),
    categories: Array.from(names).sort((a, b) => a.localeCompare(b)),
  };
}
