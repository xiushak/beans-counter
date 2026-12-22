import { useState, type FormEvent } from "react";
import { isSheetErrorText } from "@/lib/sheets/cells";
import type { TransactionDetail, TransactionEditFields } from "@/lib/transactions/types";
import styles from "@/app/transactions/transactions.module.css";
import { TransactionSaveStatus } from "./save-status";
import { useTransactionWrite } from "./use-transaction-write";

const fields = ["memo", "tags"] as const;

export function TransactionEditor({ editor, onSaved }: {
  editor: NonNullable<TransactionDetail["editor"]>;
  onSaved: () => void;
}) {
  const [saved, setSaved] = useState(editor.fields);
  const { write, busy, feedback, setFeedback } = useTransactionWrite();

  async function saveCorrection(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const changes: Partial<TransactionEditFields> = {};
    const expected: Partial<TransactionEditFields> = {};
    for (const field of fields) {
      const value = data.get(field);
      const original = saved[field];
      // Textareas normalize line endings, and single-line inputs strip them.
      const displayed = field === "memo" ? original.replace(/\r\n?/g, "\n") : original.replace(/[\r\n]/g, "");
      if (typeof value !== "string" || value === displayed) continue;
      changes[field] = value;
      expected[field] = original;
    }
    if (Object.keys(changes).length === 0) {
      setFeedback({ message: "Change a field before saving." });
      return;
    }
    if (Object.values(changes).some(isSheetErrorText)) {
      setFeedback({ message: "Replace spreadsheet error values such as #N/A before saving." });
      return;
    }

    const receipt = await write({
      type: "transaction.correct",
      payload: { sheet: editor.sheet, recordId: editor.recordId, identity: editor.identity, changes, expected },
    }, "Correction saved to Google Sheets.");
    if (receipt) {
      setSaved({ ...saved, ...changes });
      onSaved();
    }
  }

  return (
    <>
      <form className={styles.editor} onSubmit={saveCorrection}>
        <fieldset disabled={busy}>
          <label className={styles.wide}>Memo <textarea name="memo" rows={3} maxLength={1000} defaultValue={saved.memo} /></label>
          <label>Tags <input name="tags" maxLength={250} defaultValue={saved.tags} /></label>
          <button className={styles.primary} type="submit">{busy ? "Saving…" : "Save correction"}</button>
        </fieldset>
      </form>
      <TransactionSaveStatus feedback={feedback} />
    </>
  );
}
