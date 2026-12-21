"use client";

import { useRouter } from "next/navigation";
import { useRef, useState, type FormEvent } from "react";
import { CategoryFields, InlineCategoryForm, useCategoryChoices } from "@/components/category-selection";
import type { CategorySelection } from "@/lib/transactions/category-overrides";
import type { TransactionCategoryEditor } from "@/lib/transactions/types";
import { SaveError, saveWorkbookEdit } from "@/lib/workbook/save";
import styles from "../transactions.module.css";
import { TransactionSaveStatus, type TransactionSaveFeedback } from "./save-status";

export function TransactionCategoryForm({ editor }: {
  editor: Extract<TransactionCategoryEditor, { kind: "ready" }>;
}) {
  const router = useRouter();
  const [saved, setSaved] = useState(editor.override);
  const [choice, setChoice] = useState<CategorySelection>(editor.override);
  const [feedback, setFeedback] = useState<TransactionSaveFeedback | null>(null);
  const [busy, setBusy] = useState(false);
  const [categories, addCategory] = useCategoryChoices(editor.options);
  const saving = useRef(false);
  const lastRequest = useRef<{ fingerprint: string; id: string } | null>(null);
  const changed = choice.category !== saved.category || choice.subcategory !== saved.subcategory;

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!changed || saving.current) return;
    const { category, subcategory } = choice;
    const payload = { transactionId: editor.transactionId, category, subcategory, expectedRevision: saved.revision };
    const fingerprint = JSON.stringify(payload);
    if (lastRequest.current?.fingerprint !== fingerprint) {
      lastRequest.current = { fingerprint, id: crypto.randomUUID() };
    }

    saving.current = true;
    setBusy(true);
    setFeedback(null);
    try {
      const receipt = await saveWorkbookEdit({ requestId: lastRequest.current.id, type: "transaction.category.set", payload });
      lastRequest.current = null;
      setSaved({ category, subcategory, revision: receipt.id });
      setFeedback({ message: category ? "Category saved for this transaction." : "The usual category now applies.", receiptId: receipt.id });
      router.refresh();
    } catch (error) {
      setFeedback({ message: error instanceof SaveError ? error.message : "The save was not confirmed. Retry the same category." });
    } finally {
      saving.current = false;
      setBusy(false);
    }
  }

  return (
    <div className="grid gap-3">
      <p className={styles.muted}>A one-off category takes precedence over merchant rules for this transaction.</p>
      <form onSubmit={submit}>
        <fieldset className="grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end" disabled={busy}>
          <CategoryFields categories={categories} choice={choice} onChange={setChoice} emptyLabel="Use usual category" />
          <button className={styles.primary} type="submit" disabled={!changed}>
            {busy ? "Saving…" : "Save for this transaction"}
          </button>
        </fieldset>
      </form>
      <InlineCategoryForm categories={categories} choice={choice} onAdded={(addition) => setChoice(addCategory(addition))} />
      <TransactionSaveStatus feedback={feedback} />
    </div>
  );
}
