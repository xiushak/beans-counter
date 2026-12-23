import { useState, type FormEvent } from "react";
import { celebrateConfirmedSave } from "@/lib/delights/contextual/receipts";
import { CategoryFields, InlineCategoryForm, useCategoryChoices } from "@/components/category-selection";
import type { CategoryOverride, CategorySelection } from "@/lib/transactions/category-overrides";
import { updateTransactionDraft, type TransactionDraft } from "@/lib/transactions/draft";
import type { TransactionCategoryEditor } from "@/lib/transactions/types";
import styles from "@/app/transactions/transactions.module.css";
import { TransactionSaveStatus } from "./save-status";
import { useTransactionWrite } from "./use-transaction-write";

type CategorySnapshot = { transactionId: string; override: CategoryOverride; values: CategorySelection };
type CategoryDraft = TransactionDraft<CategorySnapshot, CategorySelection>;
const savedValues = (snapshot: CategorySnapshot) => snapshot.values;

export function TransactionCategoryForm({ editor, available, category, subcategory, onSaved, onReload }: {
  editor: Extract<TransactionCategoryEditor, { kind: "ready" }>;
  available: boolean;
  category?: string;
  subcategory?: string;
  onSaved: () => void;
  onReload: () => void;
}) {
  const [draft, setDraft] = useState<CategoryDraft>();
  const [submitted, setSubmitted] = useState<CategoryDraft>();
  const [categories, addCategory] = useCategoryChoices(editor.options);
  const { write, busy, feedback, setFeedback } = useTransactionWrite();
  const { transactionId, override } = editor;
  const snapshot: CategorySnapshot = {
    transactionId,
    override,
    values: override.category ? { category: override.category, subcategory: override.subcategory } :
      { category: category ?? "", subcategory: subcategory ?? "" },
  };
  const waiting = submitted?.base.transactionId === transactionId && submitted.base.override.revision === override.revision;
  const choice = draft?.values ?? (waiting ? submitted.values : snapshot.values);
  const stale = available && draft && (draft.base.transactionId !== transactionId || draft.base.override.revision !== override.revision ||
    draft.base.values.category !== snapshot.values.category || draft.base.values.subcategory !== snapshot.values.subcategory);
  const conflict = stale || feedback?.conflict;
  const allowSave = draft && available && !waiting && !conflict && (choice.category || draft.base.override.category);

  function changeChoice(values: CategorySelection) {
    setDraft((current) => updateTransactionDraft(current, snapshot, values, savedValues));
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!draft || !allowSave) return;
    const { category, subcategory } = choice;
    const receipt = await write({
      type: "transaction.category.set",
      payload: { transactionId: draft.base.transactionId, category, subcategory, expectedRevision: draft.base.override.revision },
    }, category ? "Category saved for this transaction." : "The usual category now applies.");
    if (receipt) {
      celebrateConfirmedSave({ kind: "category", id: receipt.id, category });
      setDraft(undefined);
      setSubmitted(draft);
      onSaved();
    }
  }

  return (
    <div className="grid gap-3">
      <form onSubmit={submit}>
        <fieldset className="grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end" disabled={!available || busy || waiting}>
          <CategoryFields categories={categories} choice={choice} onChange={changeChoice} emptyLabel="Use usual category" />
          <button className={styles.primary} type="submit" disabled={!allowSave}>
            {busy ? "Saving…" : "Save category"}
          </button>
        </fieldset>
      </form>
      <fieldset disabled={!available || busy || waiting}>
        <InlineCategoryForm categories={categories} choice={choice} onAdded={(addition) => changeChoice(addCategory(addition))} />
      </fieldset>
      <TransactionSaveStatus feedback={feedback} />
      {!available && <p className={styles.muted} role="status">The latest category details are unavailable.</p>}
      {stale && <p className={styles.muted} role="status">The saved category changed while you were editing.</p>}
      {conflict && <button className="account-action justify-self-start" type="button" disabled={busy} onClick={() => {
        setDraft(undefined);
        setFeedback(null);
        onReload();
      }}>Discard category draft and reload</button>}
      {(!available || waiting) && <button className="account-action justify-self-start" type="button" onClick={onReload}>Reload saved category</button>}
    </div>
  );
}
