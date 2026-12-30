import { checkingAccount, withdrawalKind } from "../planning/checking-summary";
import { createHash } from "node:crypto";
import { chartToday } from "../charts/ranges";
import { readActivity } from "../planning/cash-flow";
import { parseTransactions, TRANSACTION_HEADER } from "./data";

type Rows = readonly (readonly unknown[])[];
export { checkingAccount };

export function eventId(source: "bank" | "venmo", reference: string) {
  return source + "-" + createHash("sha256").update(reference).digest("base64url");
}

export function checkingEvents(rows: Rows, today = chartToday()) {
  return postedEvents(readActivity(rows, today).entries);
}

function postedEvents(entries: ReturnType<typeof readActivity>["entries"]) {
  return entries.filter(row => row.status === "Posted").map(row => ({
    ...row, id: eventId("bank", row.reference || JSON.stringify([row.day, row.name, row.amount])),
  }));
}

export function checkingDebits(rows: Rows, today = chartToday()) {
  return directDebits(readActivity(rows, today).entries);
}

export function directDebits(entries: ReturnType<typeof readActivity>["entries"]) {
  const charges = postedEvents(entries).flatMap(({ day, name, amount, id }) => {
    if (amount >= 0 || withdrawalKind(name) !== "direct") return [];
    const category = /\brent\b/i.test(name) ? "Housing" :
      /\b(?:utilities|electricity|water|gas|internet|utility|electric)\b/i.test(name) ? "Utilities" : "";
    return [[Date.parse(day) / 86400000 + 25569, "", checkingAccount, "", name, "Withdrawal",
      -amount / 100, "Posted", category, "", "", id]];
  });
  return parseTransactions([TRANSACTION_HEADER, ...charges]).map(t => ({ ...t, bank: true as const }));
}

// Require a posted, referenced refund. An ordinary deposit is not a negative expense.
export function checkingTransactions(rows: Rows, today = chartToday()) {
  const activity = readActivity(rows, today);
  if (activity.conflict) return directDebits(activity.entries);
  const credits = postedEvents(activity.entries).flatMap(({ day, name, amount, id, reference, income }) => {
    if (!reference || income || amount <= 0 || !/\brefund\b/i.test(name) ||
        /transfer|venmo|payroll|zelle|reimbursement|tax refund|irs/i.test(name)) return [];
    return [[Date.parse(day) / 86400000 + 25569, "", checkingAccount, "", name, "Credit",
      -amount / 100, "Posted", "", "", "", id]];
  });
  return [...directDebits(activity.entries), ...parseTransactions([TRANSACTION_HEADER, ...credits])
    .map(t => ({ ...t, bank: true as const }))];
}

export function checkingNetRows(rows: Rows) {
  return checkingTransactions(rows).map(({ cells, summary }) => [
    cells[0], checkingAccount, summary.merchant, summary.type, cells[6], summary.status, summary.category ?? "",
    "", "", cells[11], "", "", cells[6], summary.key,
  ]);
}
