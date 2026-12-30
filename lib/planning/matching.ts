import { canStartSubscription, linkable } from "./eligibility";
import type { transactionChoices, parseLinks } from "./subscriptions";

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

type Source = { links: ReturnType<typeof parseLinks>; transactions: ReturnType<typeof transactionChoices> };
type Payment = Source["transactions"][number];

function merchantKey(t: Payment) {
  return JSON.stringify([t.type, normalize(t.card), t.cardEnding ?? "", normalize(t.merchant)]);
}

// One explicit owner per payment. Learn only from earlier confirmed payments
// on the same account. Conflicting examples require an explicit decision.
export function paymentMatcher(data: Source) {
  const explicit = new Map<string, string>();
  const excluded = new Set<string>();
  const aliases = new Map<string, Map<string, string>>();
  const index = new Map(data.transactions.map(t => [t.id, t]));
  for (const { service, id, linked } of data.links) {
    if (!linked) {
      excluded.add(JSON.stringify([id, service]));
      continue;
    }
    if (explicit.has(id)) throw Error("Duplicate payment ownership");
    explicit.set(id, service);
    const t = index.get(id);
    if (!t || !canStartSubscription(t)) continue;
    const key = merchantKey(t);
    const examples = aliases.get(key) ?? new Map<string, string>();
    if (!examples.has(service) || examples.get(service)! > t.date) examples.set(service, t.date);
    aliases.set(key, examples);
  }
  return (t: Payment) => {
    if (!linkable(t)) return;
    const saved = explicit.get(t.id);
    if (saved) return saved;
    const examples = aliases.get(merchantKey(t));
    const learned = examples && [...examples].filter(([, date]) => date < t.date);
    if (learned && learned.length > 1) return;
    const service = learned?.[0]?.[0] ?? (t.type === "Charge" && merchantService(t.merchant) || serviceKey(t.merchant));
    return excluded.has(JSON.stringify([t.id, service])) ? undefined : service;
  };
}

export function linkedTransactions(data: Source, name: string) {
  const service = serviceKey(name);
  const match = paymentMatcher(data);
  return data.transactions.filter(t => match(t) === service);
}
