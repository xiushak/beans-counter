"use server";

import { chartToday } from "@/lib/charts/ranges";
import { canStartSubscription } from "@/lib/planning/checking-subscriptions";
import { linkedTransactions, serviceKey } from "@/lib/planning/matching";
import { getSubscriptionsForOwner } from "@/lib/planning/owner";
import { isTransactionKey } from "@/lib/transactions/data";

// Read on demand so opening the transaction dialog never waits on schedule data.
export async function subscriptionDraft(key: string) {
  if (typeof key !== "string" || !isTransactionKey(key)) return null;
  const result = await getSubscriptionsForOwner();
  if (result.status !== "ready") return null;
  const { data } = result;
  if (!data.prepared) return { kind: "setup" } as const;
  const transaction = data.transactions.find(t => t.key === key);
  if (!transaction || !canStartSubscription(transaction)) return null;
  const existing = data.bills.find(b => b.direction === "Money out" &&
    linkedTransactions({ transactions: [transaction], links: data.links }, b.name).length);
  if (existing) return { kind: "linked", name: existing.name, key: existing.key } as const;

  const match = data.detected.find(d => serviceKey(d.name) === serviceKey(transaction.merchant));
  return {
    kind: "ready", cards: data.cards, revision: data.revision, sample: result.source === "fixture",
    source: { ...transaction, today: chartToday(), frequency: match?.frequency },
  } as const;
}
