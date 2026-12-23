import type { SubscriptionData } from "./subscriptions";

export const normalize = (name: string) => name.trim().toLowerCase();

// Keep user-entered schedule names distinct except for known service aliases.
export function serviceKey(name: string) {
  const key = normalize(name);
  if (key === "spotify usa") return "spotify";
  if (key === "openai chatgpt plus" || key === "chatgpt plus") return "chatgpt";
  return key;
}

// Follow the ordered merchant rules in Bills & Subscriptions!L7.
// Unknown merchants still match their literal schedule name.
const merchantRules: [RegExp, string][] = [
  [/spotify/i, "spotify"],
  [/dashpass/i, "dashpass"],
  [/uber[ *]+one/i, "uber one"],
  [/amazon prime/i, "amazon prime"],
  [/openai|chatgpt/i, "chatgpt"],
  [/patreon/i, "patreon"],
  [/github/i, "github"],
  [/google.*ai plus/i, "google ai plus (google one)"],
  [/google.*google one/i, "google one (older plan)"],
  [/google \*services/i, "google services (unverified)"],
  [/adobe.*lightroom/i, "adobe lightroom 1tb"],
];

export function merchantService(merchant: string) {
  return merchantRules.find(([pattern]) => pattern.test(merchant))?.[1];
}

export function linkedTransactions(data: Pick<SubscriptionData, "links" | "transactions">, name: string) {
  const service = serviceKey(name);
  const overrides = new Map(data.links.filter(l => l.service === service).map(l => [l.id, l.linked]));
  return data.transactions.filter(t => overrides.get(t.id) ??
    (serviceKey(t.merchant) === service || (t.type === "Charge" && merchantService(t.merchant) === service)));
}
