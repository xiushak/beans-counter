import { paymentState } from "../transactions/coverage";
import type { TransactionSummary } from "../transactions/types";
import { checkingAccount, withdrawalKind } from "./checking-summary";

export function isCheckingExpense(row: TransactionSummary) {
  return row.type === "Withdrawal" && row.status === "Posted" && row.amountMinor > 0 &&
    row.card === checkingAccount && withdrawalKind(row.merchant) === "direct";
}

export function canStartSubscription(row: TransactionSummary) {
  if (/authori[sz]ation|pre[- ]?auth|pending auth|^pending$|deleted/i.test(row.status ?? "")) return false;
  return (row.type === "Manual" && row.status === "Manual expense" && row.amountMinor > 0) ||
    isCheckingExpense(row) || !!paymentState(row) ||
    (row.type === "Charge" && row.card === "Venmo" && row.amountMinor > 0 && /payment completed/i.test(row.status ?? ""));
}

export function linkable(row: TransactionSummary) {
  return canStartSubscription(row) || (row.type === "Credit" && row.amountMinor < 0 &&
    !/hold|authorization|failed|cancel+ed|reversed|declined/i.test(row.status ?? ""));
}
