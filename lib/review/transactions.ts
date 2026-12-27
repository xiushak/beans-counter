import type { ParsedTransaction } from "../transactions/data";
import type { RefundLink } from "../transactions/refund-links";
import { isTransactionDeleted, type TransactionDeletions } from "../transactions/deletion";
import type { ReviewItem } from "./queue";

export function attachReviewTransactions(
  items: readonly ReviewItem[],
  transactions: ReadonlyMap<string, ParsedTransaction | null>,
  deletions?: TransactionDeletions,
  links?: ReadonlyMap<string, RefundLink[]>,
): ReviewItem[] {
  return items.flatMap((item) => {
    const source = transactions.get(item.transactionId);
    const deleted = deletions && isTransactionDeleted(deletions, item.transactionId);
    const verified = source && item.canPropose && !item.conflictingEvidence &&
      source.summary.date === item.date && source.summary.amountMinor === item.amountMinor &&
      source.summary.merchant.trim() === item.merchant.trim() &&
      (!item.sourceUrl || item.sourceUrl === source.cells[12]);
    if (!verified) return [deleted ? { ...item, canPropose: false } : item];
    if (deleted) return [];
    const { key, category, subcategory, timeEt } = source.summary;
    return [{ ...item, transaction: { key, category, subcategory, timeEt }, refundLinks: links?.get(item.transactionId) }];
  });
}

// Refund evidence is a separate queue source. Only workbook queue rows can take Review Decisions.
export function pendingRefunds(items: ReviewItem[], transactions: ReadonlyMap<string, ParsedTransaction | null>,
  links: ReadonlyMap<string, RefundLink[]>): ReviewItem[] {
  const pending: ReviewItem[] = [];
  for (const [id, matches] of links) {
    const source = transactions.get(id);
    if (!source || source.summary.type !== "Credit" || matches[0]?.confidence === "High confidence" ||
        items.some(item => item.transactionId === id && !item.recordedDecision)) continue;
    const { date, merchant, amountMinor, status, key, category, subcategory } = source.summary;
    pending.push({ transactionId: id, date, merchant, amountMinor, dateSerial: Number(source.cells[0]),
      alertStatus: status ?? "", transaction: { key, category, subcategory }, reason: "Check refund match",
      refundLinks: matches, canPropose: false, refundReview: true });
  }
  return pending;
}
