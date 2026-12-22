import { useState, type FormEvent } from "react";
import { isSheetErrorText } from "@/lib/sheets/cells";
import { updateTransactionDraft, type TransactionDraft } from "@/lib/transactions/draft";
import type { TransactionDetail } from "@/lib/transactions/types";
import styles from "@/app/transactions/transactions.module.css";
import { TransactionSaveStatus } from "./save-status";
import { useTransactionWrite } from "./use-transaction-write";

const fields = ["memo", "tags"] as const;
type Editor = NonNullable<TransactionDetail["editor"]>;
type Values = Pick<Editor["fields"], typeof fields[number]>;
type CorrectionDraft = TransactionDraft<Editor, Values>;

function savedValues({ fields }: Editor): Values {
  // Textareas normalize line endings, and single-line inputs strip them.
  return { memo: fields.memo.replace(/\r\n?/g, "\n"), tags: fields.tags.replace(/[\r\n]/g, "") };
}

function sameSnapshot(base: Editor, editor: Editor) {
  return base.sheet === editor.sheet && base.recordId === editor.recordId && base.identity === editor.identity;
}

export function TransactionEditor({ editor, available, onSaved, onReload }: {
  editor: Editor;
  available: boolean;
  onSaved: () => void;
  onReload: () => void;
}) {
  const [draft, setDraft] = useState<CorrectionDraft>();
  const [submitted, setSubmitted] = useState<CorrectionDraft>();
  const { write, busy, feedback, setFeedback } = useTransactionWrite();
  // Keep the previous identity out of later submissions until a new snapshot arrives.
  const waiting = submitted && (!available || sameSnapshot(submitted.base, editor));
  if (submitted && !waiting) setSubmitted(undefined);
  const values = draft?.values ?? (waiting ? submitted.values : savedValues(editor));
  const stale = draft && !sameSnapshot(draft.base, editor);
  const conflict = stale || feedback?.conflict;

  function changeValue(field: keyof Values, value: string) {
    setDraft((current) => updateTransactionDraft(current, editor, { ...values, [field]: value }, savedValues));
  }

  async function saveCorrection(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!draft || !available || waiting || conflict) return;
    const { base } = draft;
    const displayed = savedValues(base);
    const changes: Partial<Values> = {};
    const expected: Partial<Values> = {};
    for (const field of fields) {
      if (draft.values[field] === displayed[field]) continue;
      changes[field] = draft.values[field];
      expected[field] = base.fields[field];
    }
    if (Object.values(changes).some(isSheetErrorText)) {
      setFeedback({ message: "Replace spreadsheet error values such as #N/A before saving." });
      return;
    }

    const receipt = await write({
      type: "transaction.correct",
      payload: { sheet: base.sheet, recordId: base.recordId, identity: base.identity, changes, expected },
    }, "Correction saved to Google Sheets.");
    if (receipt) {
      setDraft(undefined);
      setSubmitted(draft);
      onSaved();
    }
  }

  return (
    <>
      <form className={styles.editor} onSubmit={saveCorrection}>
        <fieldset disabled={!available || busy || waiting}>
          <label className={styles.wide}>Memo <textarea name="memo" rows={3} maxLength={1000} value={values.memo}
            onChange={(event) => changeValue("memo", event.target.value)} /></label>
          <label>Tags <input name="tags" maxLength={250} value={values.tags}
            onChange={(event) => changeValue("tags", event.target.value)} /></label>
          <button className={styles.primary} type="submit" disabled={!draft || Boolean(conflict)}>{busy ? "Saving…" : "Save correction"}</button>
        </fieldset>
      </form>
      <TransactionSaveStatus feedback={feedback} />
      {!available && <p className={styles.muted} role="status">The latest correction details are unavailable.</p>}
      {stale && <p className={styles.muted} role="status">The saved memo or tags changed while you were editing.</p>}
      {conflict && <button className="account-action" type="button" disabled={busy} onClick={() => {
        setDraft(undefined);
        setFeedback(null);
        onReload();
      }}>Discard correction draft and reload</button>}
      {(!available || waiting) && <button className="account-action" type="button" onClick={onReload}>Reload saved corrections</button>}
    </>
  );
}
