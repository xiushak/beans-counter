import type { TransactionSummary } from "./types";

function candidate(tx: TransactionSummary) {
  return tx.amountMinor > 0 && ["Charge", "Withdrawal", "Manual"].includes(tx.type) &&
    !/hold|declined|cancelled|canceled|reversed|failed|deleted/i.test(tx.status ?? "");
}

function signature(tx: TransactionSummary) {
  const merchant = tx.merchant.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
  return merchant && merchant !== "unknownmerchant" ? merchant + ":" + tx.amountMinor : "";
}

export function possibleMatch(a: TransactionSummary, b: TransactionSummary) {
  const key = signature(a);
  const credits = a.type === "Credit" && b.type === "Credit" && a.amountMinor < 0 && b.amountMinor < 0 &&
    ![a, b].some(t => /failed|declined|reversed|cancel+ed|deleted/i.test(t.status ?? ""));
  return a.key !== b.key && (credits || (candidate(a) && candidate(b))) && Boolean(key) && key === signature(b) &&
    Math.abs(Date.parse(a.date) - Date.parse(b.date)) <= 3 * 86400000 &&
    (a.type === "Manual" || b.type === "Manual" || a.status === "Manual refund" || b.status === "Manual refund" || (a.card === b.card && a.cardEnding === b.cardEnding));
}

// Report the closest earlier match per charge. Bound the output for recurring low-dollar charges.
export function duplicatePairs(rows: TransactionSummary[]) {
  const latest = new Map<string, TransactionSummary>();
  const pairs: [TransactionSummary, TransactionSummary][] = [];
  for (const row of [...rows].sort((a, b) => a.date.localeCompare(b.date))) {
    if (!candidate(row)) continue;
    const key = signature(row);
    if (!key) continue;
    const account = JSON.stringify([key, row.card, row.cardEnding]);
    const manual = key + ":manual";
    const previous = row.type === "Manual" ? latest.get(key)
      : [latest.get(account), latest.get(manual)].filter((tx): tx is TransactionSummary => Boolean(tx)).sort((a, b) => b.date.localeCompare(a.date))[0];
    if (previous && possibleMatch(row, previous)) pairs.push([row, previous]);
    latest.set(key, row);
    latest.set(row.type === "Manual" ? manual : account, row);
  }
  return pairs.reverse();
}
