import { isCategoryTransactionId } from "./category-overrides";
import type { indexTransactionsById } from "./data";
import { isTransactionDeleted, type TransactionDeletions } from "./deletion";
import type { CreditChoice, ReimbursementOverride } from "./reimbursement-data";

export function availableCredits(
  transactions: ReturnType<typeof indexTransactionsById>, deletions: TransactionDeletions,
  overrides: Map<string, ReimbursementOverride>, chargeId: string, amount: number,
): CreditChoice[] {
  const used = new Set(Array.from(overrides, ([id, entry]) => id === chargeId ? undefined : entry.creditId));
  return Array.from(transactions).flatMap(([id, transaction]) => {
    if (!transaction || !isCategoryTransactionId(id) || used.has(id) || isTransactionDeleted(deletions, id)) return [];
    const { key, merchant, card, date, amountMinor, type } = transaction.summary;
    return type === "Credit" && amountMinor < 0 && -amountMinor <= amount
      ? [{ id, key, merchant, card, date, amountMinor }] : [];
  }).sort((a, b) => b.date.localeCompare(a.date));
}
