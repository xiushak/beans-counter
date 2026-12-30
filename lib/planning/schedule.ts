import { isCategoryTransactionId } from "../transactions/category-overrides";

export function isSubscriptionTransactionId(value: unknown): value is string {
  return isCategoryTransactionId(value) || (typeof value === "string" && /^bank-[A-Za-z0-9_-]{43}$/.test(value));
}

export const dismissalReasons = ["No longer relevant", "Not a recurring charge"] as const;
export const directions = ["Money out", "Money in"] as const;
export const accounts = ["Checking", "Card", "Other"] as const;
export const frequencies = ["Once", "Weekly", "Every 2 weeks", "Monthly", "Quarterly", "Yearly"] as const;

export function isChoice<T extends string>(options: readonly T[], value: unknown): value is T {
  return options.some(option => option === value);
}

export function annualAmount(amount: number, cadence: string) {
  const frequency = suggestedFrequency(cadence);
  if (!frequency || frequency === "Once") return null;
  const total = amount * ({ Weekly: 52, "Every 2 weeks": 26, Monthly: 12, Quarterly: 4, Yearly: 1 })[frequency];
  return Number.isSafeInteger(total) ? total : null;
}

// Cadence evidence is prose. Leave unknown patterns for the owner to confirm.
export function suggestedFrequency(evidence = "") {
  const value = evidence.trim().toLowerCase();
  if (/^(12[- ]month plan|annual|annually)$/.test(value)) return "Yearly";
  if (/^(historical monthly charges|monthly pattern)$/.test(value)) return "Monthly";
  return frequencies.find(f => f.toLowerCase() === value) ?? "";
}
