import type { TransactionSummary } from "./types";

export function paymentState(tx: TransactionSummary) {
  if (
    tx.type !== "Charge" ||
    tx.card === "Venmo" ||
    tx.amountMinor <= 0 ||
    /hold|pending authorization|declined|cancelled|canceled|reversed|failed/i.test(
      tx.status ?? "",
    )
  )
    return;
  if (tx.status==="Assumed settled") return "assumed";
  if (/^(settled|posted|confirmed|posted charge)$/i.test(tx.status ?? ""))
    return "settled";
  if (tx.status === "Receipt verified") return "receipt";
  return "estimated";
}

export function coverageFor(items: TransactionSummary[]) {
  const totals = { assumed: 0, settled: 0, receipt: 0, estimated: 0 };
  const counts = { assumed: 0, settled: 0, receipt: 0, estimated: 0 };
  for (const tx of items) {
    const state = paymentState(tx);
    if (state) {
      totals[state] += tx.amountMinor;
      counts[state]++;
    }
  }
  return { totals, counts };
}

export const settlementPageSize = 30;

export function unsettledStatus(amount: number, receipt?: number) {
  return amount === receipt ? "Receipt verified" : "Estimated";
}
