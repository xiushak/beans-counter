import { isExpenseId, isExtraId } from "./expense-id";
import type { ParsedTransaction } from "./data";
import { isTransactionDeleted, type TransactionDeletions } from "./deletion";
import type { TransactionSummary } from "./types";

export const refundHeaders = [
  "Refund ID", "Original purchase ID", "Refund date", "Merchant", "Refund (USD)",
  "Purchase date", "Original charge (USD)", "Match confidence",
] as const;

export type RefundLink = { confidence: "Unmatched" } | {
  confidence: "High confidence" | "Likely";
  relation: "Original purchase" | "Refund";
  transaction: Pick<TransactionSummary, "key" | "merchant" | "date" | "amountMinor">;
};

function summaryOf({ summary: { key, merchant, date, amountMinor } }: ParsedTransaction) {
  return { key, merchant, date, amountMinor };
}

export function sameAccount(a: ParsedTransaction, b: ParsedTransaction) {
  if (a.summary.card !== b.summary.card || a.summary.cardEnding !== b.summary.cardEnding) return false;
  // Never let a free-text account label stand in for a verified card.
  return isExtraId(a.cells[11]) === isExtraId(b.cells[11]);
}

export function refundTarget(tx: ParsedTransaction) {
  return tx.summary.type === "Charge" || (tx.bank && tx.summary.type === "Withdrawal") ||
    (tx.manual && !tx.manual.deleted && !tx.manual.refund);
}

/** Use canonical transaction keys only. A workbook row is evidence, never a navigation URL. */
export function indexRefundLinks(
  rows: readonly (readonly unknown[])[],
  transactions: ReadonlyMap<string, ParsedTransaction | null>,
  deletions: TransactionDeletions,
) {
  const links = new Map<string, RefundLink[]>();
  if (!refundHeaders.every((header, i) => rows[0]?.[i] === header)) return links;

  // One purchase may have several partial refunds. A repeated refund ID is ambiguous.
  const counts = new Map<string, number>();
  for (const [id] of rows.slice(1)) {
    if (isExpenseId(id)) counts.set(id, (counts.get(id) ?? 0) + 1);
  }
  const groups = new Map<string, string[]>();
  for (const [id, original, date, merchant, amount, purchaseDate, charge, confidence] of rows.slice(1)) {
    if (!isExpenseId(id) || counts.get(id) !== 1 || isTransactionDeleted(deletions, id)) continue;
    const refund = transactions.get(id);
    if (!refund || refund.summary.type !== "Credit" || refund.cells[0] !== date ||
        refund.summary.merchant !== merchant || typeof amount !== "number" || amount <= 0 ||
        refund.summary.amountMinor !== -Math.round(amount * 100)) continue;
    if (confidence === "Unmatched" && (original == null || original === "")) {
      links.set(id, [{ confidence }]);
      continue;
    }
    if ((confidence !== "High confidence" && confidence !== "Likely") ||
        !isExpenseId(original) || isTransactionDeleted(deletions, original)) continue;
    const purchase = transactions.get(original);
    if (!purchase || !refundTarget(purchase) || !sameAccount(purchase, refund) ||
        purchase.summary.date > refund.summary.date ||
        [purchase, refund].some(t => /failed|cancel+ed|reversed|declined/i.test(t.summary.status ?? "")) || purchase.cells[0] !== purchaseDate ||
        typeof charge !== "number" || charge <= 0 || purchase.summary.amountMinor !== Math.round(charge * 100)) continue;
    const group = groups.get(original) ?? [];
    group.push(id);
    groups.set(original, group);
    links.set(id, [{ confidence, relation: "Original purchase", transaction: summaryOf(purchase) }]);
    const refunds = links.get(original) ?? [];
    refunds.push({ confidence, relation: "Refund", transaction: summaryOf(refund) });
    links.set(original, refunds);
  }
  for (const [purchase, credits] of groups) {
    const total = credits.reduce((n,id) => n - transactions.get(id)!.summary.amountMinor, 0);
    if (total > transactions.get(purchase)!.summary.amountMinor) {
      links.delete(purchase);
      for (const id of credits) links.delete(id);
    }
  }
  return links;
}
