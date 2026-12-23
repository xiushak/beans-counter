import { MAX_CATEGORY_LENGTH } from "../transactions/types";

type Row = { category?: string; subcategory?: string };
export type CategoryGroup = { category: string; children: string[] };

export function categoryName(row: Row) {
  return row.category?.trim() || "Uncategorized";
}

// A child label can occur under multiple parents. Keep the pair intact in GET forms.
export function childKey(category: string, child: string) {
  return JSON.stringify([category, child]);
}

export function parseChild(value: string): [string, string] | null {
  try {
    const pair = JSON.parse(value);
    if (Array.isArray(pair) && pair.length === 2 && pair.every(item =>
      typeof item === "string" && item.trim() && item.length <= MAX_CATEGORY_LENGTH)) {
      return [pair[0].trim(), pair[1].trim()];
    }
  } catch {
    return null;
  }
  return null;
}

export function categoryGroups(rows: Row[], parents: string[] = [], pairs: string[] = []) {
  const groups = new Map<string, Set<string>>();
  function add(category: string, child?: string) {
    const children = groups.get(category) ?? new Set<string>();
    if (child) children.add(child);
    groups.set(category, children);
  }
  for (const row of rows) add(categoryName(row), row.subcategory?.trim());
  for (const parent of parents) add(parent);
  for (const key of pairs) {
    const pair = parseChild(key);
    if (pair) add(...pair);
  }
  return [...groups].map(([category, children]) => ({ category, children: [...children].sort() }))
    .sort((a, b) => a.category.localeCompare(b.category));
}

export function categoryMatcher(parents: string[], pairs: string[]) {
  const whole = new Set(parents);
  const children = new Set(pairs);
  return (row: Row) => {
    if (!whole.size && !children.size) return true;
    const parent = categoryName(row);
    return whole.has(parent) || children.has(childKey(parent, row.subcategory?.trim() ?? ""));
  };
}
