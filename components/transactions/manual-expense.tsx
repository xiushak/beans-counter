"use client";

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { CategoryFields, InlineCategoryForm, useCategoryChoices } from "@/components/category-selection";
import { chartToday } from "@/lib/charts/ranges";
import type { RuleCategory } from "@/lib/review/merchant-rules";
import type { ManualEntry } from "@/lib/workbook/schema";
import styles from "@/app/transactions/transactions.module.css";
import { TransactionSaveStatus } from "./save-status";
import { useTransactionWrite } from "./use-transaction-write";

export function ManualExpense({ entry, categories, onSaved }: {
  entry?: ManualEntry; categories: RuleCategory[]; onSaved?: () => void;
}) {
  const router = useRouter();
  const form = useRef<HTMLFormElement>(null);
  const id = useRef(entry?.id);
  const [options, add] = useCategoryChoices(categories);
  const [choice, setChoice] = useState({ category: entry?.category ?? "", subcategory: entry?.subcategory ?? "" });
  const [remove, setRemove] = useState(false);
  const { write, busy, feedback, setFeedback } = useTransactionWrite();
  const duplicate = feedback?.conflict && feedback.message.startsWith("Possible duplicate.");
  const today = chartToday();

  async function save(expense: ManualEntry) {
    const result = await write({
      type: "transaction.manual.set", payload: { entry: expense, confirmDuplicate: Boolean(duplicate) },
    }, expense.deleted ? "Expense deleted." : entry?.deleted ? "Expense restored." : "Manual expense saved.");
    if (!result) return;
    if (!entry) {
      id.current = undefined;
      form.current?.reset();
      setChoice({ category: "", subcategory: "" });
    }
    (onSaved ?? router.refresh)();
  }

  return <details className={styles.panel}>
    <summary className="cursor-pointer font-semibold">
      {entry?.deleted ? "Restore manual expense" : entry ? "Edit manual expense" : "Add manual expense"}
    </summary>
    <p className={styles.muted}>Manual entries affect net spending only. For refunds, use the original account label and enter a positive amount. They do not update checking balances or gross card charges.</p>
    {!options.length && <p role="alert">Category choices unavailable. Check workbook editing access in Settings.</p>}
    {entry?.deleted ? <button className="account-action" type="button" disabled={busy || Boolean(feedback?.receiptId)}
      onClick={() => void save({ ...entry, deleted: false })}>{duplicate ? "Restore both expenses" : "Restore expense"}</button> :
    <>
      <form ref={form} className={styles.editor} onChange={() => { setFeedback(null); setRemove(false); }}
        onSubmit={event => {
          event.preventDefault();
          if (remove) return;
          const values = new FormData(event.currentTarget);
          const get = (field: string) => String(values.get(field) ?? "").trim();
          id.current ??= crypto.randomUUID();
          void save({ id: id.current, date: get("date"), merchant: get("merchant"), account: get("account"),
            ...(get("refund") ? { refund: true as const } : {}), cents: Math.round(Number(get("amount")) * 100), memo: get("memo"), tags: get("tags"), ...choice,
            deleted: false, revision: entry?.revision ?? "" });
        }}>
        <fieldset disabled={busy || Boolean(entry && feedback?.receiptId)}>
          <label>Date<input required name="date" type="date" min="1900-01-01" max={today} defaultValue={entry?.date ?? today} /></label>
          <label>Merchant<input required name="merchant" maxLength={300} defaultValue={entry?.merchant} /></label>
          <label>Amount (USD)<input required name="amount" type="number" min="0.01" max="9999999999.99" step="0.01"
            defaultValue={entry ? (entry.cents / 100).toFixed(2) : ""} /></label>
          {entry ? entry.refund && <input type="hidden" name="refund" value="yes" /> :
            <label><input type="checkbox" name="refund" /> Refund on this account</label>}
          <label>Account label<input required name="account" maxLength={150} defaultValue={entry?.account ?? "Cash"} /></label>
          <CategoryFields categories={options} choice={choice} onChange={setChoice} required />
          <label>Tags<input name="tags" maxLength={250} defaultValue={entry?.tags} /></label>
          <label className={styles.wide}>Memo<textarea name="memo" maxLength={1000} defaultValue={entry?.memo} /></label>
          <div className={styles.actions}>
            <button className="account-action account-action--primary" type="submit" disabled={remove}>
              {busy ? "Saving…" : duplicate ? "Save both expenses" : "Save expense"}
            </button>
            {entry && <button className="account-action" type="button"
              onClick={() => { setRemove(!remove); setFeedback(null); }}>{remove ? "Cancel deletion" : "Delete expense"}</button>}
            {entry && remove && <button type="button" className="account-action"
              onClick={() => void save({ ...entry, deleted: true })}>Confirm deletion</button>}
          </div>
        </fieldset>
      </form>
      {!busy && <InlineCategoryForm categories={options} choice={choice}
        onAdded={addition => { setFeedback(null); setChoice(add(addition)); }} />}
    </>}
    <TransactionSaveStatus feedback={feedback} />
  </details>;
}
