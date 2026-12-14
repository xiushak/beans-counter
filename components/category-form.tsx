"use client";

import { useRouter } from "next/navigation";
import { useRef, useState, type FormEvent } from "react";
import { MAX_RULE_SUBCATEGORY_LENGTH, type RuleCategory } from "@/lib/review/merchant-rules";
import { MAX_CATEGORY_LENGTH } from "@/lib/transactions/types";
import { SaveError, saveWorkbookEdit } from "@/lib/workbook/save";

export type CategoryAddition = { name: string; parent: string };

export function CategoryForm({ categories, initialParent = "", onAdded }: {
  categories: RuleCategory[];
  initialParent?: string;
  onAdded?: (addition: CategoryAddition) => void;
}) {
  const router = useRouter();
  const [parent, setParent] = useState(initialParent);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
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
    setMessage("");
    try {
      await saveWorkbookEdit({ requestId: lastRequest.current.id, type: "category.add", payload });
      lastRequest.current = null;
      setName("");
      setMessage(parent ? "Subcategory added." : "Category added.");
      onAdded?.(payload);
      router.refresh();
    } catch (error) {
      setMessage(error instanceof SaveError ? error.message : "The save was not confirmed. Retry the same name.");
    } finally {
      saving.current = false;
      setBusy(false);
    }
  }

  return (
    <>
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
      {message && <p className="text-sm" role="status">{message}</p>}
      {!onAdded && <details>
        <summary className="cursor-pointer">View categories and subcategories</summary>
        <dl className="mt-2 grid gap-2 text-sm">
          {categories.map(({ category, subcategories }) => (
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
