import type { SubscriptionData } from "./subscriptions";

export const normalize = (name: string) => name.trim().toLowerCase();

export function linkedTransactions(data: Pick<SubscriptionData, "links" | "transactions">, name: string) {
  const service = normalize(name);
  const overrides = new Map(data.links.filter(l => l.service === service).map(l => [l.id, l.linked]));
  return data.transactions.filter(t => overrides.get(t.id) ?? (normalize(t.merchant) === service));
}
