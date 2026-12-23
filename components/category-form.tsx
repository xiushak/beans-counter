"use client";

import { TransactionSaveStatus, type TransactionSaveFeedback } from "./transactions/save-status";
import { useRouter } from "next/navigation";
import { useRef, useState, type FormEvent } from "react";
import { MAX_RULE_SUBCATEGORY_LENGTH, type RuleCategory } from "@/lib/review/merchant-rules";
import { MAX_CATEGORY_LENGTH } from "@/lib/transactions/types";
import { SaveError, saveWorkbookEdit } from "@/lib/workbook/save";

export type CategoryAddition = { name: string; parent: string };

type CategoryFormProps = {
  categories: RuleCategory[];
  initialParent?: string;
  onAdded?: (addition: CategoryAddition) => void;
};

export function CategoryForm(props: CategoryFormProps) {
  // Selecting a newly created category resets the inputs but keeps the receipt visible.
  const [feedback, setFeedback] = useState<TransactionSaveFeedback | null>(null);
  return (
    <>
      <CategoryInputs key={props.initialParent} {...props} setFeedback={setFeedback} />
      <TransactionSaveStatus feedback={feedback} />
      {!props.onAdded && <details>
        <summary className="cursor-pointer">View categories and subcategories</summary>
        <dl className="mt-2 grid gap-2 text-sm">
          {props.categories.map(({ category, subcategories }) => (
            <div key={category} className="break-words">
              <dt className="font-semibold">{category}</dt>
              {subcategories.length > 0 && <dd>{subcategories.join(", ")}</dd>}
            </div>
          ))}
        </dl>
      </details>}
    </>
  );
}

function CategoryInputs({ categories, initialParent = "", onAdded, setFeedback }: CategoryFormProps & {
  setFeedback: (feedback: TransactionSaveFeedback | null) => void;
}) {
  const router = useRouter();
  const [parent, setParent] = useState(initialParent);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const saving = useRef(false);
  const lastRequest = useRef<{ payload: string; id: string } | null>(null);
  const limit = parent ? MAX_RULE_SUBCATEGORY_LENGTH : MAX_CATEGORY_LENGTH;

  async function addCategory(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving.current || !name.trim() || name.trim().length > limit) return;
    const payload = { name: name.trim(), parent };
    const fingerprint = JSON.stringify(payload);
    if (lastRequest.current?.payload !== fingerprint) {
      lastRequest.current = { payload: fingerprint, id: crypto.randomUUID() };
    }

    saving.current = true;
    setBusy(true);
    setFeedback(null);
    try {
      const receipt = await saveWorkbookEdit({ requestId: lastRequest.current.id, type: "category.add", payload });
      lastRequest.current = null;
      setName("");
      setFeedback({ message: parent ? "Subcategory added." : "Category added.", receiptId: receipt.id });
      onAdded?.(payload);
      router.refresh();
    } catch (error) {
      setFeedback({ message: error instanceof SaveError ? error.message : "The save was not confirmed. Retry the same name." });
    } finally {
      saving.current = false;
      setBusy(false);
    }
  }

  return (
    <form onSubmit={addCategory}>
      <fieldset disabled={busy} className="grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
        <label className="grid min-w-0 gap-1 text-sm font-semibold">Parent category
          <select className="account-action min-w-0" value={parent} onChange={(event) => setParent(event.target.value)}>
            <option value="">None (top-level category)</option>
            {categories.map(({ category }) => <option value={category} key={category}>{category}</option>)}
          </select>
        </label>
        <label className="grid min-w-0 gap-1 text-sm font-semibold">{parent ? "Subcategory name" : "Category name"}
          <input className="account-action min-w-0" value={name} onChange={(event) => setName(event.target.value)} maxLength={limit} required />
        </label>
        <button className="account-action justify-self-start" type="submit" disabled={!name.trim() || name.trim().length > limit}>
          {busy ? "Saving…" : parent ? "Add subcategory" : "Add category"}
        </button>
      </fieldset>
    </form>
  );
}
