import { isCategoryTransactionId } from "./category-overrides";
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
    if (isCategoryTransactionId(id)) counts.set(id, (counts.get(id) ?? 0) + 1);
  }
  for (const [id, original, date, merchant, amount, purchaseDate, charge, confidence] of rows.slice(1)) {
    if (!isCategoryTransactionId(id) || counts.get(id) !== 1 || isTransactionDeleted(deletions, id)) continue;
    const refund = transactions.get(id);
    if (!refund || refund.summary.type !== "Credit" || refund.cells[0] !== date ||
        refund.summary.merchant !== merchant || typeof amount !== "number" || amount <= 0 ||
        refund.summary.amountMinor !== -Math.round(amount * 100)) continue;
    if (confidence === "Unmatched" && (original == null || original === "")) {
      links.set(id, [{ confidence }]);
      continue;
    }
    if ((confidence !== "High confidence" && confidence !== "Likely") ||
        !isCategoryTransactionId(original) || isTransactionDeleted(deletions, original)) continue;
    const purchase = transactions.get(original);
    if (!purchase || purchase.summary.type !== "Charge" || purchase.cells[0] !== purchaseDate ||
        typeof charge !== "number" || charge <= 0 || purchase.summary.amountMinor !== Math.round(charge * 100)) continue;
    links.set(id, [{ confidence, relation: "Original purchase", transaction: summaryOf(purchase) }]);
    const refunds = links.get(original) ?? [];
    refunds.push({ confidence, relation: "Refund", transaction: summaryOf(refund) });
    links.set(original, refunds);
  }
  return links;
}
