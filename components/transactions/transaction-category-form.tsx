import { useState, type FormEvent } from "react";
import { CategoryFields, InlineCategoryForm, useCategoryChoices } from "@/components/category-selection";
import type { CategorySelection } from "@/lib/transactions/category-overrides";
import type { TransactionCategoryEditor } from "@/lib/transactions/types";
import styles from "@/app/transactions/transactions.module.css";
import { TransactionSaveStatus } from "./save-status";
import { useTransactionWrite } from "./use-transaction-write";

export function TransactionCategoryForm({ editor, category, subcategory, onSaved }: {
  editor: Extract<TransactionCategoryEditor, { kind: "ready" }>;
  category?: string;
  subcategory?: string;
  onSaved: () => void;
}) {
  const [saved, setSaved] = useState(editor.override);
  const [choice, setChoice] = useState<CategorySelection>(editor.override.category
    ? editor.override
    : { category: category ?? "", subcategory: subcategory ?? "" });
  const [categories, addCategory] = useCategoryChoices(editor.options);
  const { write, busy, feedback } = useTransactionWrite();
  const changed = choice.category !== (saved.category || category || "") ||
    choice.subcategory !== (saved.category ? saved.subcategory : subcategory || "");
  const allowSave = choice.category ? changed : Boolean(saved.category);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!allowSave) return;
    const { category, subcategory } = choice;
    const receipt = await write({
      type: "transaction.category.set",
      payload: { transactionId: editor.transactionId, category, subcategory, expectedRevision: saved.revision },
    }, category ? "Category saved for this transaction." : "The usual category now applies.");
    if (receipt) {
      setSaved({ category, subcategory, revision: receipt.id });
      onSaved();
    }
  }

  return (
    <div className="grid gap-3">
      <form onSubmit={submit}>
        <fieldset className="grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end" disabled={busy}>
          <CategoryFields categories={categories} choice={choice} onChange={setChoice} emptyLabel="Use usual category" />
          <button className={styles.primary} type="submit" disabled={!allowSave}>
            {busy ? "Saving…" : "Save category"}
          </button>
        </fieldset>
      </form>
      <InlineCategoryForm categories={categories} choice={choice} onAdded={(addition) => setChoice(addCategory(addition))} />
      <TransactionSaveStatus feedback={feedback} />
    </div>
  );
}
