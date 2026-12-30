import { isCategoryTransactionId } from "./category-overrides";

export function isBankId(id: unknown): id is string {
  return typeof id === "string" && /^bank-[A-Za-z0-9_-]{43}$/.test(id);
}

export function isExtraId(id: unknown): id is string {
  return isBankId(id) || (typeof id === "string" && /^manual-[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(id));
}

export function isExpenseId(id: unknown): id is string {
  return isCategoryTransactionId(id) || isExtraId(id);
}
