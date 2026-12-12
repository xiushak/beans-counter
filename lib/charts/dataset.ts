import { buildMonthlyReport } from "../reports/monthly";
import type { MonthlyReport, ReportContribution } from "../reports/types";
import { addMinor, type ChartDataset } from "./series";

type Range = readonly (readonly unknown[])[];
type DailyTotals = {
  gross: number | null;
  net: number | null;
  grossByCard: Map<string, number>;
  netByCard: Map<string, Map<string, number>>;
  categories: Map<string, number>;
};

export function buildChartDataset(ranges: readonly Range[], now: Date, source: MonthlyReport["source"]): ChartDataset {
  const first = buildMonthlyReport(ranges, undefined, now, source);
  const days = new Map<string, DailyTotals>();
  const grossCards = new Map<string, string>();
  const netCards = new Map<string, string>();
  const names = new Set<string>();

  function addContribution(row: ReportContribution, metric: "gross" | "net") {
    const day: DailyTotals = days.get(row.date) ?? { gross: null, net: null, categories: new Map(), grossByCard: new Map(), netByCard: new Map() };
    day[metric] = addMinor(day[metric], row.amountMinor);
    const category = row.category?.trim();
    if (row.card && metric === "gross") {
      day.grossByCard.set(row.card, addMinor(day.grossByCard.get(row.card) ?? null, row.amountMinor));
    }
    if (row.card && metric === "net") {
      netCards.set(row.card, row.card);
      const byCategory = day.netByCard.get(row.card) ?? new Map<string, number>();
      byCategory.set(category ?? "", addMinor(byCategory.get(category ?? "") ?? null, row.amountMinor));
      day.netByCard.set(row.card, byCategory);
    }
    if (metric === "net" && category) {
      names.add(category);
      day.categories.set(category, addMinor(day.categories.get(category) ?? null, row.amountMinor));
    }
    days.set(row.date, day);
  }

  for (const month of first.availableMonths) {
    const report = month === first.month ? first : buildMonthlyReport(ranges, month, now, source);
    if (report.status === "unavailable") throw new Error("Monthly report unavailable");
    for (const { key, label } of report.grossByCard) grossCards.set(key, label);
    report.contributions.gross.forEach((row) => addContribution(row, "gross"));
    report.contributions.net.forEach((row) => addContribution(row, "net"));
  }

  const options = (cards: Map<string, string>) => Array.from(cards, ([value, label]) => ({ value, label }))
    .sort((a, b) => a.label.localeCompare(b.label));

  return {
    cards: { gross: options(grossCards), net: options(netCards) },
    month: first.month,
    days: Array.from(days, ([date, day]) => ({
      date,
      gross: day.gross,
      net: day.net,
      grossByCard: Array.from(day.grossByCard, ([card, amountMinor]) => ({ card, amountMinor })),
      netByCard: Array.from(day.netByCard).flatMap(([card, byCategory]) =>
        Array.from(byCategory, ([category, amountMinor]) => ({ card, category, amountMinor }))),
      categories: Array.from(day.categories, ([name, amountMinor]) => ({ name, amountMinor })),
    })).sort((a, b) => a.date.localeCompare(b.date)),
    categories: Array.from(names).sort((a, b) => a.localeCompare(b)),
  };
}
