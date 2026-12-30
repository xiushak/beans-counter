"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState, type FormEvent } from "react";
import { CategoryFields, InlineCategoryForm, useCategoryChoices } from "@/components/category-selection";
import type { CategorySelection } from "@/lib/transactions/category-overrides";
import type { ReviewQueue } from "@/lib/review/queue";
import type { MerchantRule } from "@/lib/review/merchant-rules";
import { useTransactionWrite } from "@/components/transactions/use-transaction-write";
import { displayAmount } from "@/lib/format";
import { loadCategoryPreview, ruleImpact } from "@/lib/review/category-preview";
import { TransactionSaveStatus } from "@/components/transactions/save-status";

export function MerchantRuleEditor({ editor, merchantDraft }: {
  editor: NonNullable<ReviewQueue["ruleEditor"]>;
  merchantDraft: string;
}) {
  const router = useRouter();
  const { write, busy, feedback, setFeedback } = useTransactionWrite();
  const [loading, setLoading] = useState(false);
  const [preview, setPreview] = useState<{ key: string; matches: ReturnType<typeof ruleImpact> }>();
  const [enabled, setEnabled] = useState(true);
  const [editing, setEditing] = useState<MerchantRule>();
  const [deleting, setDeleting] = useState<MerchantRule>();
  const [choice, setChoice] = useState<CategorySelection>({ category: "", subcategory: "" });
  const [categories, addCategory] = useCategoryChoices(editor.categories);
  const [merchant, setMerchant] = useState(merchantDraft);

  const draft = useRef({ merchant, choice });
  const status = useRef<HTMLDivElement>(null);

  const replacement = { merchant: merchant.trim(), ...choice, enabled };
  const previewKey = JSON.stringify([editing, deleting, replacement]);
  const confirmed = preview?.key === previewKey;
  const impact = confirmed && <div className="grid gap-2 text-sm sm:col-span-3" role="status">
    <strong>{preview.matches.length} historical matches · {preview.matches.filter(m => m.changes).length} potential changes</strong>
    <p>Current active transactions only. Split allocations stay intact. Removed rules revert to workbook categorization.</p>
    {preview.matches.length > 0 && <ul className="grid max-h-60 gap-2 overflow-auto">
      {preview.matches.map(({ row, current, result }) => <li key={row.key} className="break-words">
        {row.date} · {row.merchant} · {row.card} · {displayAmount(row.amountMinor)}
        <div>{current} → {result}{row.split && " · Split retained"}</div>
      </li>)}
    </ul>}
  </div>;

  async function previewRule() {
    setLoading(true);
    setFeedback(null);
    try {
      const { rows } = await loadCategoryPreview();
      setPreview({ key: previewKey, matches: ruleImpact(rows, deleting ?? editing, deleting ? undefined : replacement) });
    } catch {
      setFeedback({ message: "Could not check historical matches. Reload and try again." });
    } finally {
      setLoading(false);
    }
  }

  function startEdit(rule?: MerchantRule) {
    setFeedback(null);
    setPreview(undefined);
    setEnabled(rule?.enabled ?? true);
    if (rule) draft.current = { merchant, choice };
    setEditing(rule);
    setMerchant(rule?.merchant ?? draft.current.merchant);
    setChoice(rule ? { category: rule.category, subcategory: rule.subcategory } : draft.current.choice);
    if (rule) document.getElementById("rule-merchant")?.focus();
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editor.canAdd || busy || deleting) return;
    const payload = { merchant: merchant.trim(), ...choice };
    if (!payload.merchant) {
      setFeedback({ message: "Enter the merchant name as shown on the transaction." });
      return;
    }
    if (!confirmed) return previewRule();
    const receipt = editing
      ? await write({ type: "merchant.rule.update", payload: { expected: editing, replacement: { ...payload, enabled } } }, "Rule updated.")
      : await write({ type: "merchant.rule.add", payload }, "Rule enabled. Matching transactions now use this category in reports.");
    if (receipt) {
      setPreview(undefined);
      setEnabled(true);
      setEditing(undefined);
      setMerchant(editing ? draft.current.merchant : "");
      setChoice(editing ? draft.current.choice : { category: "", subcategory: "" });
      router.refresh();
    }
  }

  async function remove(expected: MerchantRule) {
    if (!confirmed) return previewRule();
    if (await write({ type: "merchant.rule.delete", payload: { expected } }, `Rule for ${expected.merchant} deleted.`)) {
      setDeleting(undefined);
      setPreview(undefined);
      router.refresh();
    }
    status.current?.focus();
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
            <fieldset className="grid gap-3 sm:grid-cols-3" disabled={busy || loading || !!deleting}>
              <label className="grid gap-1 text-sm font-semibold">Merchant as shown
                <input className="account-action min-w-0" id="rule-merchant" value={merchant} onChange={(event) => setMerchant(event.target.value)} maxLength={300} required />
              </label>
              <CategoryFields categories={categories} choice={choice} onChange={setChoice} required />
              {editing && <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" name="enabled" checked={enabled} onChange={event => setEnabled(event.target.checked)} /> Enable rule
              </label>}
              {!deleting && impact}
              <button className="account-action justify-self-start" type="submit">{loading ? "Checking…" : !confirmed ? "Preview rule" : busy ? "Saving…" : editing ? "Save changes" : "Add and enable rule"}</button>
              {editing && <button type="button" className="justify-self-start underline" onClick={() => startEdit()}>Cancel</button>}
            </fieldset>
          </form>
          <InlineCategoryForm categories={categories} choice={choice} onAdded={(addition) => setChoice(addCategory(addition))} />
        </>
      ) : <p><Link className="underline" href="/settings" prefetch={false}>Set up workbook editing</Link> to manage rules.</p>}
      <div ref={status} tabIndex={-1}><TransactionSaveStatus feedback={feedback} /></div>
      {editor.rules.length > 0 && <details>
        <summary className="cursor-pointer">Existing rules ({editor.rules.length})</summary>
        <ul className="mt-2 grid gap-2 text-sm">
          {editor.rules.map((rule) =>
            <li key={rule.row} className="flex flex-wrap items-center gap-3">
              <span className="min-w-0 flex-1 break-words">
                <strong>{rule.merchant}</strong> · {[rule.category, rule.subcategory, rule.enabled ? "" : "Disabled"].filter(Boolean).join(" · ")}
              </span>
              {editor.canAdd && !editing && !deleting && <>
                <button type="button" disabled={busy || loading} className="underline" aria-label={`Edit rule for ${rule.merchant}`}
                  onClick={() => startEdit(rule)}>Edit</button>
                <button type="button" disabled={busy || loading} className="underline" aria-label={`Delete rule for ${rule.merchant}`}
                  onClick={() => { setFeedback(null); setPreview(undefined); setDeleting(rule); }}>Delete</button>
              </>}
              {deleting?.row === rule.row && <div className="flex w-full flex-wrap items-center gap-3">
                <p>Delete the rule for {deleting.merchant}? Past and future matches may change category. Transactions will stay intact.</p>
                {impact}
                <button type="button" disabled={busy || loading} className="account-action" onClick={() => { setPreview(undefined); setDeleting(undefined); }}>Cancel</button>
                <button type="button" disabled={busy || loading} className="underline" onClick={() => remove(deleting)}>
                  {loading ? "Checking…" : !confirmed ? "Preview removal" : busy ? "Deleting…" : "Delete rule"}
                </button>
              </div>}
            </li>)}
        </ul>
      </details>}
    </section>
  );
}
