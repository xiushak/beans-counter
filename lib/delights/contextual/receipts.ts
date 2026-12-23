import { contextual } from "../config/contextual";
import type { EditReceipt, WorkbookEdit } from "../../workbook/schema";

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
  | { kind: "category"; id: string; category: string; subcategory: string; source: "transaction" | "rule" }
  | { kind: "review"; id: string };

/** Only category assignments and saved merchant rules use the sorting box. */
export function categoryDelightForEdit(edit: WorkbookEdit, receipt: EditReceipt): ConfirmedDelight | undefined {
  if (receipt.id !== edit.requestId) return;
  switch (edit.type) {
    case "transaction.category.set":
    case "merchant.rule.add":
    case "merchant.rule.update": {
      const { category, subcategory } = edit.type === "merchant.rule.update" ? edit.payload.replacement : edit.payload;
      return { kind: "category", id: receipt.id, category, subcategory,
        source: edit.type === "transaction.category.set" ? "transaction" : "rule" };
    }
  }
}

export const confirmedDelightEvent = "beansprout:confirmed-delight";

// Call only after saveWorkbookEdit has validated the receipt.
export function celebrateConfirmedSave(detail: ConfirmedDelight) {
  window.dispatchEvent(new CustomEvent(confirmedDelightEvent, { detail }));
}
