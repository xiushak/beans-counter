import { date, dataRows, money } from "../planning/data";
import { isExpenseId } from "./expense-id";
import { refundHeaders } from "./refund-links";
import { venmoHeaders } from "../review/venmo";
import { checkingAccount, checkingEvents, eventId } from "./checking";
import { transactionIdFromEmail, isCategoryTransactionId } from "./category-overrides";
import type { indexTransactionsById } from "./data";
import { isTransactionDeleted, type TransactionDeletions } from "./deletion";
import { sharesFor, type CreditChoice, type ReimbursementOverride } from "./reimbursement-data";

// Reserve likely links as well as confirmed refunds until the owner unlinks them.
// An unreadable table makes card receipts unavailable without blocking other payments.
export function reservedRefunds(rows: Rows): Set<string> | null {
  if (rows.length > 1000 || !refundHeaders.every((h,i) => rows[0]?.[i] === h)) return null;
  const ids = new Set<string>();
  for (const row of rows.slice(1)) {
    if (row.every(v => v == null || v === "")) continue;
    if (!isExpenseId(row[0])) return null;
    if (row[1] || row[7] !== "Unmatched") ids.add(row[0]);
  }
  return ids;
}

export function availableCredits(
  transactions: ReturnType<typeof indexTransactionsById>, deletions: TransactionDeletions,
  overrides: Map<string, ReimbursementOverride>, chargeId: string, amount: number, receipts: CreditChoice[] = [],
  refunds: ReadonlySet<string> | null = new Set(),
): CreditChoice[] {
  const purchase = transactions.get(chargeId)?.summary;
  if (!purchase || amount <= 0) return [];
  const cards: CreditChoice[] = [];
  for (const [id, transaction] of transactions) {
    if (!refunds || refunds.has(id) || !transaction || !isCategoryTransactionId(id) || isTransactionDeleted(deletions, id)) continue;
    const { key, merchant, card, date, amountMinor, type, status } = transaction.summary;
    if (type === "Credit" && amountMinor < 0 && !/failed|reversed|declined|cancel+ed/i.test(status ?? "")) {
      cards.push({ id, key, merchant, card, date, amountMinor });
    }
  }
  const reserved = receiptUsage(overrides, chargeId);
  return cards.concat(receipts).flatMap(row => {
    if (refunds?.has(row.id)) return [];
    const availableMinor = -row.amountMinor - (reserved.get(row.id) ?? 0);
    return availableMinor > 0 && row.date >= purchase.date ? [{ ...row, availableMinor }] : [];
  }).sort((a,b) => b.date.localeCompare(a.date));
}

export function receiptUsage(overrides: Map<string, ReimbursementOverride>, except?: string) {
  const used = new Map<string, number>();
  for (const [id, entry] of overrides) {
    if (id === except) continue;
    for (const { creditId, cents } of sharesFor(entry)) {
      const reserved = entry.creditId && entry.allocatedMinor === undefined ? Infinity : cents;
      used.set(creditId, (used.get(creditId) ?? 0) + reserved);
    }
  }
  return used;
}

export function receiptMatches(choices: CreditChoice[], id: string, received: number,
  allocation?: { cents: number; available: number; total: number }) {
  const item = choices.find(c => c.id === id);
  if (!item || !item.availableMinor) return false;
  if (!allocation) return item.availableMinor === -item.amountMinor && received === -item.amountMinor;
  return allocation.available === item.availableMinor && allocation.total === -item.amountMinor &&
    allocation.cents > 0 && allocation.cents <= item.availableMinor && allocation.cents <= received;
}

type Rows = readonly (readonly unknown[])[];

export function receiptChoices(bank: Rows, venmo: Rows, today: string): CreditChoice[] {
  const choices = new Map<string, CreditChoice | null>();
  const add = (choice: CreditChoice) => choices.set(choice.id, choices.has(choice.id) ? null : choice);
  // Only identifiable incoming person-to-person payments can be claimed.
  // A cash-out, generic deposit, or a second view of a Venmo payment is never a new receipt.
  const rows = dataRows(venmo, venmoHeaders);
  const venmoIds = new Set(rows.flatMap(row => [String(row[12] ?? "").toLowerCase(), transactionIdFromEmail(row[13])]));
  const posted = new Map<string, string>();
  const excluded = new Set(bank.flatMap(row => {
    const notes = String(row[4] ?? "");
    const ref = notes.match(/\bConfirmation ([\w-]+) \|/i)?.[1] ?? notes.match(/#all\/([a-f\d]{12,32})$/i)?.[1];
    if (!ref) return [];
    const key = ref.toLowerCase();
    const email = notes.match(/#all\/([a-f\d]{12,32})$/i)?.[1];
    if (venmoIds.has(key) || (email && venmoIds.has(email.toLowerCase())) ||
        /venmo|cash[ -]?out|transfer|\breview\b/i.test(String(row[1]) + " " + notes)) return [key];
    if (row[3] === "Posted") {
      const evidence = JSON.stringify(row.slice(0,3));
      if (posted.has(key) && posted.get(key) !== evidence) return [key];
      posted.set(key, evidence);
    }
    return [];
  }));
  for (const { day, name, amount, id, reference, income } of checkingEvents(bank, today)) {
    if (!reference || excluded.has(reference) || income || !/\b(?:zelle|reimbursement)\b/i.test(name) || /venmo|cash[ -]?out/i.test(name)) continue;
    if (amount <= 0 || /\b(?:venmo|transfer|payroll|paycheck|salary|payday|cashout)\b/i.test(name)) continue;
    add({ id, key: id, date: day, merchant: name, card: checkingAccount, amountMinor: -amount });
  }
  const seen = new Set<unknown>();
  const duplicates = new Set<unknown>();
  for (const row of rows) {
    for (const value of [row[12], transactionIdFromEmail(row[13])]) {
      if (seen.has(value)) duplicates.add(value);
      seen.add(value);
    }
  }
  for (const row of rows) {
    const ref = row[12], email = transactionIdFromEmail(row[13]);
    if (row[1] !== "Received" || !["Review", "Other receipt"].includes(String(row[8])) || row[9] ||
        typeof ref !== "string" || !/^[a-z0-9]{12,30}$/i.test(ref) || !email || duplicates.has(ref) || duplicates.has(email) ||
        typeof row[0] !== "number" || typeof row[3] !== "number" || typeof row[2] !== "string" || !row[2].trim()) continue;
    const day = date(row[0]), amount = money(row[3]);
    if (!day || day > today || !amount || amount < 0) continue;
    const id = eventId("venmo", ref);
    add({ id, key: id, date: day, merchant: [row[2], row[4]].filter(Boolean).join(" · "), card: "Venmo", amountMinor: -amount });
  }
  return [...choices.values()].filter((choice): choice is CreditChoice => !!choice);
}
