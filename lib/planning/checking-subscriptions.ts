import { paymentState } from "../transactions/coverage";
import type { TransactionSummary } from "../transactions/types";
import { checkingAccount, withdrawalKind } from "./checking-summary";
import { serviceKey } from "./matching";
import { nextOccurrence } from "./recurrence";
import type { readSubscriptions } from "./data";
import type { transactionChoices, parseLinks } from "./subscriptions";

export function isCheckingExpense(row: TransactionSummary) {
  return row.type === "Withdrawal" && row.status === "Posted" && row.amountMinor > 0 &&
    row.card === checkingAccount && withdrawalKind(row.merchant) === "direct";
}

export function canStartSubscription(row: TransactionSummary) {
  return isCheckingExpense(row) || !!paymentState(row) ||
    (row.type === "Charge" && row.card === "Venmo" && row.amountMinor > 0 && /payment completed/i.test(row.status ?? ""));
}

export function nextPayment(date: string, frequency: string, today: string) {
  const cutoff = new Date(Date.parse(date > today ? date : today) + 86400000).toISOString().slice(0, 10);
  return nextOccurrence(date, frequency, cutoff) ?? "";
}

type Detected = ReturnType<typeof readSubscriptions>["detected"][number] & { checking?: boolean };
type Choices = ReturnType<typeof transactionChoices>;

// Use calendar anchors for month ends. Allow weekends and posting delays, but
// never infer a pattern from multiple payments on a single day.
function cadence(rows: Choices) {
  const [latest, middle, first] = rows;
  for (const frequency of ["Weekly", "Every 2 weeks", "Monthly", "Quarterly", "Yearly"]) {
    const tolerance = frequency === "Weekly" ? 1 : frequency === "Every 2 weeks" ? 2 : 3;
    const second = nextPayment(first.date, frequency, first.date);
    const third = nextPayment(first.date, frequency, second);
    const fits = (actual: string, expected: string) =>
      Math.abs(Date.parse(actual) - Date.parse(expected)) <= tolerance * 86400000;
    if (fits(middle.date, second) && fits(latest.date, third)) return frequency;
  }
}

export function withCheckingSuggestions(existing: Detected[], transactions: Choices, links: ReturnType<typeof parseLinks>, today: string) {
  const detected = [...existing];
  const known = new Set(existing.map(d => serviceKey(d.name)));
  const excluded = new Set(links.filter(l => !l.linked).map(l => l.service + ":" + l.id));
  const groups = new Map<string, Choices>();
  for (const row of transactions) {
    if (!isCheckingExpense(row) || row.date > today) continue;
    const service = serviceKey(row.merchant);
    if (known.has(service) || excluded.has(service + ":" + row.id)) continue;
    const group = groups.get(service) ?? [];
    group.push(row);
    groups.set(service, group);
  }
  for (const group of groups.values()) {
    if (group.length < 3) continue;
    group.sort((a, b) => b.date.localeCompare(a.date));
    const frequency = cadence(group);
    if (!frequency) continue;
    const latest = group[0];
    const due = nextPayment(latest.date, frequency, latest.date);
    if (Date.parse(today) - Date.parse(due) > 3 * 86400000) continue;
    detected.push({
      key: -detected.length - 1, name: latest.merchant, checking: true, alerts: group.length,
      lastAlert: latest.date, average: Math.round(group.reduce((n, t) => n + t.amountMinor, 0) / group.length),
      lastEmail: null, emailAmount: null, frequency, nextRenewal: due, renewalPrice: latest.amountMinor,
      status: "Checking",
    });
  }
  return detected;
}
