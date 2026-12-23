import { contextual } from "../config/contextual";

export function createReceiptTracker(limit: number = contextual.receiptLimit) {
  const seen = new Set<string>();
  return (id: string) => {
    if (seen.has(id)) return false;
    seen.add(id);
    if (seen.size > limit) seen.delete(seen.values().next().value!);
    return true;
  };
}

export type ConfirmedDelight =
  | { kind: "category"; id: string; category: string }
  | { kind: "review"; id: string };

export const confirmedDelightEvent = "beansprout:confirmed-delight";

// Call only after saveWorkbookEdit has validated the receipt.
export function celebrateConfirmedSave(detail: ConfirmedDelight) {
  window.dispatchEvent(new CustomEvent(confirmedDelightEvent, { detail }));
}
