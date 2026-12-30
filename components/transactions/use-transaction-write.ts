import { useRef, useState } from "react";
import { SaveError, saveWorkbookEdit } from "@/lib/workbook/save";
import { categoryDelightForEdit, celebrateConfirmedSave } from "@/lib/delights/contextual/receipts";
import type { WorkbookEdit } from "@/lib/workbook/schema";
import type { TransactionSaveFeedback } from "./save-status";

type TransactionEditKind = Extract<WorkbookEdit["type"], `transaction.${string}` | `merchant.rule.${string}` | "subscription.change">;
type TransactionWrite = {
  [Kind in TransactionEditKind]: Omit<Extract<WorkbookEdit, { type: Kind }>, "requestId">;
}[TransactionEditKind];

export function useTransactionWrite() {
  const lastRequest = useRef<{ fingerprint: string; id: string } | null>(null);
  const submitting = useRef(false);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<TransactionSaveFeedback | null>(null);

  async function write(edit: TransactionWrite, successMessage: string) {
    if (submitting.current) return null;
    const fingerprint = JSON.stringify(edit);
    if (lastRequest.current?.fingerprint !== fingerprint) {
      lastRequest.current = { fingerprint, id: crypto.randomUUID() };
    }

    submitting.current = true;
    setBusy(true);
    setFeedback(null);
    try {
      const request = { ...edit, requestId: lastRequest.current.id };
      const receipt = await saveWorkbookEdit(request);
      lastRequest.current = null;
      setFeedback({ message: successMessage, receiptId: receipt.id });
      const delight = categoryDelightForEdit(request, receipt);
      if (delight) celebrateConfirmedSave(delight);
      return receipt;
    } catch (error) {
      setFeedback(error instanceof SaveError ? { message: error.message, conflict: error.status === 409 } :
        { message: "The save was not confirmed. Retry the same change." });
      return null;
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  }

  return { write, busy, feedback, setFeedback };
}
