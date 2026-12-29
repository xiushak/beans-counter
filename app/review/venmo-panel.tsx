"use client";

import { BulkEditor } from "@/components/bulk-editor";

import { CategoryFields, InlineCategoryForm, useCategoryChoices } from "@/components/category-selection";
import type { RuleCategory } from "@/lib/review/merchant-rules";
import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { TransactionTimestamp } from "@/components/transactions/transaction-metadata";
import { displayAmount } from "@/lib/format";
import type { VenmoQueue } from "@/lib/review/venmo";
import { treatments } from "@/lib/workbook/schema";
import { saveWorkbookEdit } from "@/lib/workbook/save";

export function VenmoPanel({ queue, writable, categories }: { categories: RuleCategory[]; queue?: VenmoQueue; writable: boolean }) {
  const [options, add] = useCategoryChoices(categories);
  const [choice, setChoice] = useState({ category: "", subcategory: "" });
  const router = useRouter();
  const [selected, select] = useState("");
  const [treatment, choose] = useState<typeof treatments[number] | "">("");
  const [filter, setFilter] = useState("");
  const [search, setSearch] = useState("");
  const [message, setMessage] = useState("");
  const [saving, setSaving] = useState(false);
  const [refreshing, refresh] = useTransition();
  const requests = useRef(new Map<string, string>());
  if (!queue) return <p role="status">Venmo review is unavailable. Check Venmo Activity in Sheets.</p>;
  const items = queue.items.filter(item => [item.name, item.memo, item.direction, item.date, displayAmount(item.amount)]
    .join(" ").toLowerCase().includes(filter.trim().toLowerCase()));
  const busy = saving || refreshing;
  return <section className="report-panel grid gap-3">
    <h2>Venmo review ({queue.items.length})</h2>
    <p>These payments are excluded from spending until resolved. Saving updates Venmo Activity directly.</p>
    {!writable && <p>Connect workbook editing in Settings to save decisions.</p>}
    <p role="status">{message}</p>
    {queue.items.length > 0 && <details>
      <summary className="cursor-pointer">Review payments, newest first</summary>
      <input className="my-3 w-full rounded border p-2" aria-label="Filter Venmo" placeholder="Search name, memo, direction or date"
        disabled={busy} value={filter} onChange={e => setFilter(e.target.value)} />
      {writable && <BulkEditor venmo={items} categories={options} />}
      {!items.length && <p>No matching payments.</p>}
      {items.map(item => <article key={item.row} className="grid gap-2 border-b py-3">
        <div className="flex flex-wrap justify-between gap-2">
          <strong>{item.direction} · {item.name} · {displayAmount(item.amount)}</strong>
          <span>{item.date && <TransactionTimestamp date={item.date} />} · Row {item.row}</span>
        </div>
        <p className="break-words">{item.memo || "No memo"} {item.email &&
          <a className="underline" target="_blank" rel="noopener noreferrer" href={"https://mail.google.com/mail/u/0/#all/" + item.email}>Receipt</a>}</p>
        {item.remaining !== undefined ? <p>{item.remaining > 0
          ? displayAmount(item.remaining) + " remaining. Open another charge to allocate this receipt."
          : "Receipt amount changed. Check its allocations."}</p> : !item.id ? <p>Check duplicate IDs, existing decisions or missing details in Sheets.</p> :
          writable && <button disabled={busy} className="account-action justify-self-start" onClick={() => {
            select(selected === item.id ? "" : item.id); choose(""); setChoice({ category: "", subcategory: "" }); setSearch(""); setMessage("");
          }}>{selected === item.id ? "Cancel" : "Resolve"}</button>}
        {item.remaining === undefined && writable && item.id && selected === item.id && <form className="grid gap-3" onSubmit={async e => {
          e.preventDefault();
          if (busy || !treatment) return;
          const fields = new FormData(e.currentTarget);
          const payload = { id: item.id, revision: item.revision, treatment,
            category: treatment === "Spending" ? choice.category : "",
            subcategory: treatment === "Spending" ? choice.subcategory : "", charge: String(fields.get("charge") ?? "") };
          const key = JSON.stringify(payload);
          const requestId = requests.current.get(key) ?? crypto.randomUUID();
          requests.current.set(key, requestId);
          setSaving(true); setMessage("");
          try {
            await saveWorkbookEdit({ type: "venmo.resolve", requestId, payload });
            select(""); setMessage("Venmo decision saved. Gmail updates on the next sync.");
            refresh(() => router.refresh());
          } catch (error) {
            setMessage(error instanceof Error ? error.message : "Save unconfirmed. Retry the same decision.");
          } finally { setSaving(false); }
        }}>
          <select className="rounded border p-2" aria-label="Treatment" required disabled={busy} value={treatment}
            onChange={e => choose(treatments.find(t => t === e.target.value) ?? "")}>
            <option value="">Choose treatment</option>
            {treatments.filter(t => item.direction === "Paid" ? t !== "Reimbursement" && t !== "Other receipt" : t !== "Spending")
              .map(t => <option key={t}>{t}</option>)}
          </select>
          {treatment === "Spending" && <fieldset disabled={busy} className="grid gap-2">
            <CategoryFields categories={options} choice={choice} onChange={setChoice} required />
          </fieldset>}
          {treatment === "Reimbursement" && <>
            <input className="rounded border p-2" placeholder="Find a charge by merchant, date or amount" aria-label="Find charge"
              value={search} disabled={busy} onChange={e => setSearch(e.target.value)} />
            <select key={search} className="w-full min-w-0 rounded border p-2" aria-label="Original charge" name="charge" required disabled={busy}>
              <option value="">Choose original charge</option>
              {queue.charges.filter(c => c.date <= item.date && c.amountMinor >= item.amount &&
                [c.merchant, c.card, c.date, displayAmount(c.amountMinor)].join(" ").toLowerCase().includes(search.trim().toLowerCase()))
                .map(c => <option key={c.id} value={c.id}>{c.id === item.suggested && "Suggested · "}{c.date} · {c.merchant} · {displayAmount(c.amountMinor)} · {c.card} · {c.id.slice(-5)}</option>)}
            </select>
          </>}
          <button className="account-action justify-self-start" disabled={busy || !treatment}>Save decision</button>
        </form>}
        {item.remaining === undefined && writable && item.id && selected === item.id && treatment === "Spending" && !busy &&
          <InlineCategoryForm categories={options} choice={choice} onAdded={addition => setChoice(add(addition))} />}
      </article>)}
    </details>}
  </section>;
}
