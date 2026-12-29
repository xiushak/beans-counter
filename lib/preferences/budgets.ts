import { MAX_CATEGORY_LENGTH } from "../transactions/types";

export type Budget = { category: string; limit: number };

export function readBudgets(value: unknown): Budget[] {
  if (!Array.isArray(value)) return [];
  const budgets = new Map<string, Budget>();
  for (const row of value) {
    if (typeof row?.category !== "string" || !Number.isSafeInteger(row.limit) || row.limit <= 0) continue;
    const category = row.category.trim();
    if (category && category.length <= MAX_CATEGORY_LENGTH) budgets.set(category, { category, limit: row.limit });
  }
  return [...budgets.values()];
}

export function budgetProgress(budgets: Budget[], totals: { label: string; amountMinor: number }[]) {
  const spending = new Map(totals.map(row => [row.label, row.amountMinor]));
  return budgets.map(({ category, limit }) => {
    const spent = spending.get(category) ?? 0;
    return { category, limit, spent, remaining: limit - spent };
  });
}
