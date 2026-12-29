import { readBudgets, type Budget } from "./budgets";
import { eastern } from "../transactions/timestamp";

export const panels = {
  summary: "Monthly summary", insights: "Spending insights", category: "Spending by category",
  card: "Spending by card", budgets: "Category budgets", checking: "Checking account", transactions: "Transaction breakdown",
};
export type Panel = keyof typeof panels;
export const panelIds = Object.keys(panels) as Panel[];
export const pages = { "/": "Overview", "/transactions": "Transactions", "/charts": "Charts" };
export function landing(value?: string) {
  return typeof value === "string" && Object.hasOwn(pages, value) ? value : "/";
}
export const sizes = [25, 30, 50, 100];
export function pageSize(value?: string) {
  return sizes.find(size => String(size) === value) ?? 30;
}
export const dates = { short: "Jan 31, 2026", us: "MM/DD/YYYY", international: "DD/MM/YYYY" };
export const labels = { both: "Amounts and percentages", amount: "Amounts only", share: "Percentages only" };
export const defaults = {
  percent: 3, zone: eastern, date: "short", clock24: false, labels: "both", privacy: false,
  hiddenTransactions: [] as string[], compact: false, budgets: [] as Budget[],
  landing: "/", size: 30, limit: 0, order: panelIds, hidden: [] as Panel[],
};
export type Preferences = typeof defaults;

export function parsePreferences(raw: string | null): Preferences {
  if (!raw) return defaults;
  try {
    const data = JSON.parse(raw);
    const validPanels = (values: unknown): values is Panel[] => Array.isArray(values) &&
      new Set(values).size === values.length && values.every(id => panelIds.includes(id));
    const zone = typeof data.zone === "string" ? data.zone : eastern;
    new Intl.DateTimeFormat("en-US", { timeZone: zone });
    return {
      zone,
      percent: Number.isFinite(data.percent) && data.percent >= 0 && data.percent <= 100 ? data.percent : 3,
      limit: Number.isSafeInteger(data.limit) && data.limit > 0 ? data.limit : 0,
      date: typeof data.date === "string" && Object.hasOwn(dates, data.date) ? data.date : defaults.date,
      labels: typeof data.labels === "string" && Object.hasOwn(labels, data.labels) ? data.labels : defaults.labels,
      hiddenTransactions: Array.isArray(data.hiddenTransactions)
        ? data.hiddenTransactions.filter((key: unknown) => typeof key === "string" && /^[a-zA-Z0-9_-]{43}$/.test(key)) : [],
      compact: data.compact === true, budgets: readBudgets(data.budgets),
      privacy: data.privacy === true, clock24: data.clock24 === true,
      landing: landing(data.landing), size: pageSize(String(data.size)),
      order: validPanels(data.order) ? [...data.order, ...panelIds.filter(id => !data.order.includes(id))] : panelIds,
      hidden: validPanels(data.hidden) ? data.hidden : [],
    };
  } catch { return defaults; }
}
