import type { TransactionSummary } from "../transactions/types";
import { merchantRuleKey, type MerchantRule, type RuleCategory } from "./merchant-rules";

export type CategoryRow = Pick<TransactionSummary, "key" | "date" | "amountMinor" | "merchant" | "category" | "subcategory" | "card"> & {
  identity?: { transactionId: string; revision: string };
  protected?: boolean;
  split: boolean;
};

export type CategoryPreview = { rows: CategoryRow[]; categories: RuleCategory[] };

export function categoryLabel(value: Pick<TransactionSummary, "category" | "subcategory">) {
  return [value.category, value.subcategory].filter(Boolean).join(" / ") || "Uncategorized";
}

export function ruleImpact(rows: CategoryRow[], before?: MerchantRule, after?: Omit<MerchantRule, "row">) {
  const previous = before?.enabled && merchantRuleKey(before.merchant);
  const next = after?.enabled && merchantRuleKey(after.merchant);
  return rows.flatMap(row => {
    const key = merchantRuleKey(row.merchant);
    if (key !== previous && key !== next) return [];
    const current = categoryLabel(row);
    const result = row.protected ? "One-off category retained"
      : !row.identity ? "Check identity in Sheets"
      : after && key === next ? categoryLabel(after) : "Workbook fallback";
    return [{ row, current, result, changes: !row.protected && !!row.identity && result !== current }];
  });
}

export async function loadCategoryPreview(): Promise<CategoryPreview> {
  const response = await fetch("/api/v1/edit-preview?mode=category", { cache: "no-store" });
  if (!response.ok) throw new Error("Could not verify category data. Check workbook access and retry.");
  return response.json();
}
