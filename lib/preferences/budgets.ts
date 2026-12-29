import { MAX_CATEGORY_LENGTH } from "../transactions/types";
import { isMonth } from "../reports/date-filters";

// Undated preferences are the legacy baseline. A dated zero ends a limit.
export type Budget = { category: string; limit: number; effective?: string };

export function readBudgets(value: unknown): Budget[] {
  if (!Array.isArray(value)) return [];
  const budgets = new Map<string, Budget>();
  for (const row of value) {
    if (typeof row?.category !== "string" || !Number.isSafeInteger(row.limit) || row.limit < 0) continue;
    if (row.effective !== undefined ? !isMonth(row.effective) : !row.limit) continue;
    const category = row.category.trim();
    if (!category || category.length > MAX_CATEGORY_LENGTH) continue;
    const budget: Budget = { category, limit: row.limit };
    if (row.effective) budget.effective = row.effective;
    budgets.set(JSON.stringify([category, row.effective]), budget);
  }
  return [...budgets.values()];
}

export function budgetsForMonth(history: Budget[], month: string) {
  const active = new Map<string, Budget>();
  for (const row of history) {
    const effective = row.effective ?? "";
    if (effective <= month && effective >= (active.get(row.category)?.effective ?? "")) {
      active.set(row.category, row);
    }
  }
  return [...active.values()].filter(row => row.limit > 0);
}

export function budgetProgress(budgets: Budget[], totals: { label: string; amountMinor: number }[]) {
  const spending = new Map(totals.map(row => [row.label, row.amountMinor]));
  return budgets.map(({ category, limit }) => {
    const spent = spending.get(category) ?? 0;
    return { category, limit, spent, remaining: limit - spent };
  });
}
