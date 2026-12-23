export const MERCHANT_RULES_RANGE = "'Transaction Review'!K6:N206";
export const CATEGORY_RULE_OPTIONS_RANGE = "'Category Settings'!A5:I60";
export const CATEGORY_ADDITIONS_START = 6;
export const CATEGORY_ADDITIONS_END = 205;
export const CATEGORY_ADDITIONS_RANGE = `'Category Settings'!K5:M${CATEGORY_ADDITIONS_END}`;
export const MAX_RULE_SUBCATEGORY_LENGTH = 100;

export const categoryAdditionHeaders = ["Additional category", "Subcategory parent", "Additional subcategory"] as const;

export const merchantRuleHeaders = ["Merchant exactly as shown", "Category", "Subcategory", "Apply rule"] as const;

export type RuleCategory = { category: string; subcategories: string[] };
export type MerchantRule = { row: number; merchant: string; category: string; subcategory: string; enabled: boolean };

export function merchantRuleKey(merchant: string) {
  // Match the workbook's LOWER(TRIM(...)) lookup.
  return merchant.replace(/^ +| +$/g, "").replace(/ +/g, " ").toLowerCase();
}

export function categoryRuleOptions(
  rows: readonly (readonly unknown[])[],
  additions: readonly (readonly unknown[])[] = [],
): RuleCategory[] {
  const header = rows[0];
  if (header?.[0] !== "Spending Category" || header[4] !== "Shopping subcategory" ||
      header[7] !== "Spending Category" || header[8] !== "Subcategory") return [];

  const categories = new Map<string, Set<string>>();
  for (const [category] of rows.slice(1, 17)) {
    if (typeof category === "string" && category.trim()) categories.set(category, new Set());
  }
  const extraRows = categoryAdditionHeaders.every((header, index) => additions[0]?.[index] === header) ? additions.slice(1) : [];
  for (const [category] of extraRows) {
    if (typeof category === "string" && category.trim() && !categories.has(category)) categories.set(category, new Set());
  }
  for (const [, , , , shopping, , , category, subcategory] of rows.slice(1)) {
    if (typeof shopping === "string" && shopping.trim()) categories.get("Shopping")?.add(shopping);
    if (typeof category === "string" && typeof subcategory === "string" && subcategory.trim()) {
      categories.get(category)?.add(subcategory);
    }
  }
  for (const [, parent, subcategory] of extraRows) {
    if (typeof parent === "string" && typeof subcategory === "string" && subcategory.trim()) categories.get(parent)?.add(subcategory);
  }
  return Array.from(categories, ([category, subcategories]) => ({ category, subcategories: [...subcategories] }));
}

export function readMerchantRules(rows: readonly (readonly unknown[])[]): MerchantRule[] | null {
  if (!merchantRuleHeaders.every((name, index) => rows[0]?.[index] === name)) return null;
  return rows.slice(1).flatMap(([merchant, category, subcategory, enabled], index) => {
    if (typeof merchant !== "string" || !merchant.trim()) return [];
    return [{
      row: index + 7, merchant, category: typeof category === "string" ? category : "",
      subcategory: typeof subcategory === "string" ? subcategory : "", enabled: enabled === true,
    }];
  });
}
