import { createHash } from "node:crypto";
import { chartToday } from "../charts/ranges";
import { readActivity } from "../planning/cash-flow";
import { parseTransactions, TRANSACTION_HEADER } from "./data";

type Rows = readonly (readonly unknown[])[];
export const checkingAccount = "Wells Fargo checking";

export function eventId(source: "bank" | "venmo", reference: string) {
  return source + "-" + createHash("sha256").update(reference).digest("base64url");
}

export function checkingEvents(rows: Rows, today = chartToday()) {
  const { entries } = readActivity(rows, today);
  return entries.filter(row => row.status === "Posted").map(row => ({
    ...row, id: eventId("bank", row.reference || JSON.stringify([row.day, row.name, row.amount])),
  }));
}

export function checkingDebits(rows: Rows, today = chartToday()) {
  const charges = checkingEvents(rows, today).flatMap(({ day, name, amount, id }) => {
    if (amount >= 0 || /^withdrawal$/i.test(name) ||
        /\b(?:venmo|transfer|card (?:payment|payoff)|credit crd|cc payment|payment to (?:chase|discover|citi))\b/i.test(name)) return [];
    const category = /\brent\b/i.test(name) ? "Housing" :
      /\b(?:utilities|electricity|water|gas|internet|utility|electric)\b/i.test(name) ? "Utilities" : "";
    return [[Date.parse(day) / 86400000 + 25569, "", checkingAccount, "", name, "Withdrawal",
      -amount / 100, "Posted", category, "", "", id]];
  });
  return parseTransactions([TRANSACTION_HEADER, ...charges]);
}

export function checkingNetRows(rows: Rows) {
  return checkingDebits(rows).map(({ cells, summary }) => [
    cells[0], checkingAccount, summary.merchant, summary.type, cells[6], summary.status, summary.category ?? "",
    "", "", cells[11], "", "", cells[6], summary.key,
  ]);
}
