"use client";

import { useRouter } from "next/navigation";
import { useRef, useState, type FormEvent } from "react";
import { isSheetErrorText } from "@/lib/sheets/cells";
import { SaveError, saveWorkbookEdit } from "@/lib/workbook/save";
import { MAX_CATEGORY_LENGTH, type TransactionDetail, type TransactionEditFields } from "@/lib/transactions/types";
import styles from "../transactions.module.css";
import { TransactionSaveStatus, type TransactionSaveFeedback } from "./save-status";

const fields = ["memo", "category", "subcategory", "tags"] as const;

type TransactionEditorProps = {
  editor: NonNullable<TransactionDetail["editor"]>;
  transactionKey: string;
};

export function TransactionEditor({ editor, transactionKey }: TransactionEditorProps) {
  const [feedback, setFeedback] = useState<TransactionSaveFeedback | null>(null);

  return (
    <section className={styles.panel} aria-labelledby="transaction-editor-heading">
      <h2 id="transaction-editor-heading">Correct transaction</h2>
      {editor.edited && <p className={styles.muted}>Edited in Beans Counter</p>}
      <p className={styles.muted}>Edit the source row values. Merchant rules may still affect the category shown in reports.</p>
      {/* Keep the save feedback when a refreshed snapshot resets the form fields. */}
      <CorrectionForm key={JSON.stringify(editor.fields)} editor={editor} transactionKey={transactionKey} onFeedback={setFeedback} />
      <TransactionSaveStatus feedback={feedback} />
    </section>
  );
}

function CorrectionForm({ editor, transactionKey, onFeedback }: TransactionEditorProps & {
  onFeedback: (feedback: TransactionSaveFeedback | null) => void;
}) {
  const router = useRouter();
  const lastRequest = useRef<{ fingerprint: string; id: string } | null>(null);
  const submitting = useRef(false);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);

  async function saveCorrection(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting.current || saved) return;

    const data = new FormData(event.currentTarget);
    const changes: Partial<TransactionEditFields> = {};
    const expected: Partial<TransactionEditFields> = {};
    for (const field of fields) {
      const value = data.get(field);
      const original = editor.fields[field];
      // Textareas normalize line endings, and single-line inputs strip them.
      const displayed = field === "memo" ? original.replace(/\r\n?/g, "\n") : original.replace(/[\r\n]/g, "");
      if (typeof value !== "string" || value === displayed) continue;
      changes[field] = value;
      expected[field] = original;
    }
    if (Object.keys(changes).length === 0) {
      onFeedback({ message: "Change a field before saving." });
      return;
    }
    if (Object.values(changes).some(isSheetErrorText)) {
      onFeedback({ message: "Replace spreadsheet error values such as #N/A before saving." });
      return;
    }

    const payload = { sheet: editor.sheet, recordId: editor.recordId, identity: editor.identity, changes, expected };
    const fingerprint = JSON.stringify(payload);
    if (lastRequest.current?.fingerprint !== fingerprint) {
      lastRequest.current = { fingerprint, id: crypto.randomUUID() };
    }

    submitting.current = true;
    setBusy(true);
    onFeedback(null);
    try {
      const receipt = await saveWorkbookEdit({ requestId: lastRequest.current.id, type: "transaction.correct", payload });
      setSaved(true);
      onFeedback({ message: "Correction saved to Google Sheets.", receiptId: receipt.id });
      router.replace(`/transactions/${transactionKey}`);
      router.refresh();
    } catch (error) {
      onFeedback({ message: error instanceof SaveError ? error.message : "The save was not confirmed. Retry the same change." });
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  }

  return (
    <form className={styles.editor} onSubmit={saveCorrection}>
      <fieldset disabled={busy || saved}>
        <label className={styles.wide}>Memo <textarea name="memo" rows={3} maxLength={1000} defaultValue={editor.fields.memo} /></label>
        <label>Category <input name="category" maxLength={MAX_CATEGORY_LENGTH} defaultValue={editor.fields.category} /></label>
        <label>Subcategory <input name="subcategory" maxLength={250} defaultValue={editor.fields.subcategory} /></label>
        <label>Tags <input name="tags" maxLength={250} defaultValue={editor.fields.tags} /></label>
        <button className={styles.primary} type="submit">{busy ? "Saving…" : "Save correction"}</button>
      </fieldset>
    </form>
  );
}
