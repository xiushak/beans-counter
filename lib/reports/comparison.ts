import { categoryName } from "./category-filters";
import type { MonthComparison, ReportContribution } from "./types";

export function comparisonDays(month: string, today: string) {
  if (month > today.slice(0, 7)) return 0;
  const [year, number] = month.split("-").map(Number);
  const elapsed = month === today.slice(0, 7) ? Number(today.slice(-2)) : new Date(Date.UTC(year, number, 0)).getUTCDate();
  return Math.min(elapsed, new Date(Date.UTC(year, number - 1, 0)).getUTCDate());
}

type Bucket = { total: number; rows: ReportContribution[] };
type Change = { label: string; current: Bucket; prior: Bucket; delta: number };

export function spendingChanges(comparison: MonthComparison, dimension: "category" | "merchant") {
  const groups = new Map<string, Change>();
  for (const period of ["current", "prior"] as const) {
    for (const row of comparison[period].rows) {
      const label = dimension === "category" ? categoryName(row) : row.label.trim().replace(/\s+/g, " ") || "Unlabeled transaction";
      const key = dimension === "merchant" ? label.toLowerCase() : label;
      const group: Change = groups.get(key) ?? {
        label, current: { total: 0, rows: [] }, prior: { total: 0, rows: [] }, delta: 0,
      };
      group[period].rows.push(row);
      group[period].total += row.amountMinor;
      group.delta = group.current.total - group.prior.total;
      groups.set(key, group);
    }
  }
  return [...groups.values()].filter(group => group.delta !== 0)
    .sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta) || a.label.localeCompare(b.label));
}
