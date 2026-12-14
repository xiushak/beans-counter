"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState, type FormEvent } from "react";
import { CategoryFields, InlineCategoryForm, useCategoryChoices } from "@/components/category-selection";
import type { CategorySelection } from "@/lib/transactions/category-overrides";
import type { ReviewQueue } from "@/lib/review/queue";
import { SaveError, saveWorkbookEdit } from "@/lib/workbook/save";

export function MerchantRuleEditor({ editor, merchantDraft }: {
  editor: NonNullable<ReviewQueue["ruleEditor"]>;
  merchantDraft: string;
}) {
  const router = useRouter();
  const inFlight = useRef(false);
  const lastRequest = useRef<{ fingerprint: string; id: string } | null>(null);
  const [choice, setChoice] = useState<CategorySelection>({ category: "", subcategory: "" });
  const [categories, addCategory] = useCategoryChoices(editor.categories);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editor.canAdd || inFlight.current) return;
    const form = event.currentTarget;
    const data = new FormData(form);
    const payload = {
      merchant: String(data.get("merchant") ?? "").trim(),
      ...choice,
    };
    if (!payload.merchant) {
      setMessage("Enter the merchant name as shown on the transaction.");
      return;
    }

    const fingerprint = JSON.stringify(payload);
    if (lastRequest.current?.fingerprint !== fingerprint) lastRequest.current = { fingerprint, id: crypto.randomUUID() };
    inFlight.current = true;
    setBusy(true);
    setMessage("");
    try {
      await saveWorkbookEdit({ requestId: lastRequest.current.id, type: "merchant.rule.add", payload });
      lastRequest.current = null;
      form.reset();
      setChoice({ category: "", subcategory: "" });
      setMessage("Rule enabled. Matching transactions now use this category in reports.");
      router.refresh();
    } catch (error) {
      setMessage(error instanceof SaveError ? error.message : "The save was not confirmed. Retry the same rule.");
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }

  return (
    <section id="merchant-rules" className="report-panel grid gap-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2>Merchant categorization rules</h2>
        <Link className="underline text-sm" href="/settings#categories" prefetch={false}>Manage categories</Link>
      </div>
      <p className="report-panel__description">Rules match the full merchant name, ignoring letter case and extra spaces. An enabled rule applies to past and future matches in reports.</p>
      {editor.canAdd ? (
        <>
          <form onSubmit={save}>
            <fieldset className="grid gap-3 sm:grid-cols-3" disabled={busy}>
              <label className="grid gap-1 text-sm font-semibold">Merchant as shown
                <input className="account-action min-w-0" name="merchant" defaultValue={merchantDraft} maxLength={300} required />
              </label>
              <CategoryFields categories={categories} choice={choice} onChange={setChoice} required />
              <button className="account-action justify-self-start" type="submit">{busy ? "Saving…" : "Add and enable rule"}</button>
            </fieldset>
          </form>
          <InlineCategoryForm categories={categories} choice={choice} onAdded={(addition) => setChoice(addCategory(addition))} />
        </>
      ) : <p><Link className="underline" href="/settings" prefetch={false}>Set up workbook editing</Link> to add rules.</p>}
      {message && <p role="status" className="text-sm">{message}</p>}
      {editor.rules.length > 0 && <details>
        <summary className="cursor-pointer">Existing rules ({editor.rules.length})</summary>
        <ul className="mt-2 grid gap-2 text-sm">
          {editor.rules.map(({ merchant, category, subcategory, enabled }, index) =>
            <li key={`${merchant}-${index}`} className="break-words">
              <strong>{merchant}</strong> · {[category, subcategory, enabled ? "" : "Disabled"].filter(Boolean).join(" · ")}
            </li>)}
        </ul>
      </details>}
    </section>
  );
}
