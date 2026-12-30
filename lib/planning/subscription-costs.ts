import { paymentState } from "../transactions/coverage";
import type { TransactionSummary } from "../transactions/types";
import { annualAmount } from "./schedule";

type MonthCost = { month: string; charges: number; credits: number; net: number };

export function subscriptionCosts(linked: readonly TransactionSummary[], today: string, cadence: string) {
  const months = new Map<string, MonthCost>();
  const daily = new Map<string, number | null>();
  let charges = 0, credits = 0, count = 0, estimates = 0;
  for (const row of linked) {
    if (row.date > today) continue;
    const amount = row.amountMinor;
    const state = paymentState(row);
    const credit = row.type === "Credit" && amount < 0 && !/failed|reversed|declined|cancel+ed/i.test(row.status ?? "");
    const venmo = row.type === "Charge" && row.card === "Venmo" && amount > 0 && /payment completed/i.test(row.status ?? "");
    if (!state && !credit && !venmo) continue;
    const month = row.date.slice(0, 7);
    const bucket = months.get(month) ?? { month, charges: 0, credits: 0, net: 0 };
    if (credit) {
      credits += amount;
      bucket.credits += amount;
    } else {
      charges += amount;
      bucket.charges += amount;
      count++;
      if (state === "estimated") estimates++;
      // More than one charge on the same day is ambiguous. Never treat their sum as a renewal price.
      daily.set(row.date, daily.has(row.date) ? null : amount);
    }
    bucket.net += amount;
    months.set(month, bucket);
  }
  if (![charges, credits].every(Number.isSafeInteger)) return null;
  const prices = [...daily].sort(([a], [b]) => b.localeCompare(a));
  const changes = prices.flatMap(([date, amount], index) => {
    const previous = prices[index + 1]?.[1];
    if (amount == null || previous == null || amount === previous) return [];
    const delta = amount - previous;
    return [{ date, amount, previous, delta, annual: annualAmount(delta, cadence) }];
  });
  return {
    charges, credits, net: charges + credits, count, estimates, changes,
    latestChange: changes.find(change => change.date === prices[0]?.[0]),
    months: [...months.values()].sort((a, b) => b.month.localeCompare(a.month)),
  };
}
