import { reconcile, type Entry } from "../../../planning/reconciliation";
import { nextOccurrence } from "../../../planning/recurrence";
import { displayAmount } from "../../../format";
import { directions, isChoice, suggestedFrequency } from "../../../planning/schedule";
import type { SubscriptionData } from "../../../planning/subscriptions";

export type Bill = SubscriptionData["bills"][number];
export type View = "line" | "garden" | "belt";
const dayMs = 86_400_000;
const growthDays = { leafy: 90, mature: 365 };

export function daysBetween(start: string, end: string) {
  return (Date.parse(end) - Date.parse(start)) / dayMs;
}

export function isUpcoming(bill: Bill, today: string) {
  return bill.included && isChoice(directions, bill.direction) && !!bill.nextDate && bill.nextDate >= today;
}

// Only the conveyor projects recurring dates. Keep the editable workbook anchor intact.
export function entriesFor(bills: Bill[], view: View, today: string, posted: Entry[] = []) {
  const candidates = bills.map(bill => {
    if (view !== "belt" || !bill.nextDate || bill.nextDate >= today) return bill;
    return { ...bill, nextDate: nextOccurrence(bill.nextDate, bill.frequency, today) };
  }).filter(bill => {
    if (view === "garden") {
      const frequency = suggestedFrequency(bill.frequency);
      return bill.included && bill.direction === "Money out" && frequency !== "" && frequency !== "Once";
    }
    return isUpcoming(bill, today) && (view === "belt" || bill.direction === "Money out");
  });
  const plans = view === "belt" ? candidates.flatMap(bill =>
    bill.cashAccount === "Checking" && bill.nextDate && bill.amount ?
      [{ bill, day: bill.nextDate, name: bill.name, amount: bill.direction === "Money in" ? bill.amount : -bill.amount }] : []) : [];
  const { replaced } = reconcile(plans, posted);
  const settled = new Set(Array.from(replaced.keys(), plan => plan.bill));
  return candidates.flatMap(bill => {
    if (!settled.has(bill) || !bill.nextDate) return [bill];
    const after = new Date(Date.parse(bill.nextDate) + dayMs).toISOString().slice(0, 10);
    const nextDate = nextOccurrence(bills.find(row => row.key === bill.key)?.nextDate ?? bill.nextDate, bill.frequency, after);
    return nextDate ? [{ ...bill, nextDate }] : [];
  }).sort((a, b) => {
    if (a.nextDate === b.nextDate) return a.key - b.key;
    if (!a.nextDate) return 1;
    if (!b.nextDate) return -1;
    return a.nextDate.localeCompare(b.nextDate);
  });
}

export function estimate(bill: Bill) {
  return bill.amount === null ? "Variable" : displayAmount(bill.amount);
}

// Size reflects only the span of observed charges, never the age of a contract.
export function plantGrowth(history: readonly { date: string; type: string }[], today: string) {
  const dates = history.filter(t => t.type === "Charge" && t.date <= today).map(t => t.date).sort();
  const span = dates.length > 1 ? daysBetween(dates[0], dates[dates.length - 1]) : 0;
  if (!span) return "unknown";
  if (span >= growthDays.mature) return "mature";
  return span >= growthDays.leafy ? "leafy" : "sprout";
}

export const growthNotes = {
  unknown: "Fewer than two linked charge dates",
  sprout: `Linked charges span under ${growthDays.leafy} days`,
  leafy: `Linked charges span ${growthDays.leafy} to ${growthDays.mature - 1} days`,
  mature: `Linked charges span at least ${growthDays.mature} days`,
};

export function yearlyCost(bill: Bill) {
  const frequency = suggestedFrequency(bill.frequency);
  if (!frequency || frequency === "Once" || bill.amount === null) return null;
  return bill.amount * ({ Weekly: 52, "Every 2 weeks": 26, Monthly: 12, Quarterly: 4, Yearly: 1 })[frequency];
}

export function scheduleTotal(bills: Bill[], value: (bill: Bill) => number | null) {
  let total = 0;
  let unknown = 0;
  for (const bill of bills) {
    const amount = value(bill);
    if (amount === null) unknown++;
    else total += amount;
  }
  return displayAmount(total) + (unknown ? " + " + unknown + " variable" : "");
}

export function destination(bill: Bill) {
  return bill.cashAccount === "Card" ? bill.card || "Unspecified card" : bill.cashAccount || "Unspecified";
}
