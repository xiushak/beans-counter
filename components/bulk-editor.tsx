"use client";

import { useState, useRef } from "react";
import { useRouter } from "next/navigation";
import { CategoryFields } from "./category-selection";
import { displayAmount } from "@/lib/format";
import { batchLimit as limit, categoryChange, detailChange, proposalChange, sameSelection, saveBatch, venmoChange,
  type BulkLine, type BulkSnapshot, type Treatment } from "@/lib/review/bulk";
import { loadCategoryPreview, type CategoryPreview } from "@/lib/review/category-preview";
import type { RuleCategory } from "@/lib/review/merchant-rules";
import { isDecision, type DecisionKind, type ReviewItem } from "@/lib/review/queue";
import type { VenmoQueue } from "@/lib/review/venmo";
import type { TransactionSummary } from "@/lib/transactions/types";
import { saveWorkbookEdit } from "@/lib/workbook/save";

type Input =
  | { transactions: TransactionSummary[] }
  | { reviews: ReviewItem[] }
  | { venmo: VenmoQueue["items"]; categories: RuleCategory[] };

type Item = { key: string; label: string } & (
  | { kind: "transaction"; tx: TransactionSummary }
  | { kind: "review"; review: ReviewItem }
  | { kind: "venmo"; payment: VenmoQueue["items"][number] }
);

function choices(input: Input): Item[] {
  if ("transactions" in input) return input.transactions.filter(tx => tx.type !== "Manual").map(tx => ({
    kind: "transaction", tx, key: tx.key,
    label: [tx.date, tx.merchant, tx.card, displayAmount(tx.amountMinor)].join(" · "),
  }));
  if ("reviews" in input) return input.reviews.filter(row => row.canPropose && !row.conflictingEvidence &&
    !row.refundReview && !row.recordedDecision && row.latestDecisionOperationId !== undefined).map(review => ({
    kind: "review", review, key: review.transactionId,
    label: [review.date, review.merchant, displayAmount(review.amountMinor), review.reason].join(" · "),
  }));
  return input.venmo.filter(row => row.id && row.remaining === undefined).map(payment => ({
    kind: "venmo", payment, key: payment.id,
    label: [payment.date, payment.direction, payment.name, displayAmount(payment.amount), payment.memo].filter(Boolean).join(" · "),
  }));
}

const actions = {
  category: "Assign category",
  tags: "Replace tags",
  reimbursement: "Expect full reimbursement",
  proposal: "Record review proposal",
  venmo: "Resolve Venmo",
} as const;

type Action = keyof typeof actions;

async function previewDetails(picked: Item[], mode: "tags" | "reimbursement") {
  const params = new URLSearchParams({ mode });
  for (const item of picked) params.append("key", item.key);
  const response = await fetch("/api/v1/edit-preview?" + params, { cache: "no-store" });
  if (!response.ok) throw Error("Unable to check the selected transactions. Check workbook access and retry.");
  const details: BulkSnapshot[] = await response.json();
  return new Map(details.map(tx => [tx.key, tx]));
}

export function BulkEditor(input: Input) {
  const router = useRouter();
  const [selected, setSelected] = useState<string[]>([]);
  const [action, setAction] = useState<Action>("venmo" in input ? "venmo" : "category");
  const [catalog, setCatalog] = useState<CategoryPreview>();
  const [category, setCategory] = useState({ category: "", subcategory: "" });
  const [tags, setTags] = useState("");
  const [decision, setDecision] = useState<DecisionKind>("approve");
  const [note, setNote] = useState("");
  const [treatment, setTreatment] = useState<Treatment | "">("");
  const [lines, setLines] = useState<BulkLine[]>();
  const [saved, setSaved] = useState(0);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [started, setStarted] = useState(false);
  const lock = useRef(false);
  const pause = useRef(false);
  const items = choices(input);
  const eligible = items.filter(item => item.kind !== "venmo" || (
    treatment === "Spending" ? item.payment.direction === "Paid" :
    treatment === "Other receipt" ? item.payment.direction === "Received" : !!treatment));
  const picked = eligible.filter(item => selected.includes(item.key));
  const edits = (lines ?? []).flatMap(line => line.edit ? [line.edit] : []);
  const needsCategory = action === "category" || (action === "venmo" && treatment === "Spending");
  const options = "venmo" in input ? input.categories : catalog?.categories;
  const allActions: Action[] = "transactions" in input ? ["category", "tags", "reimbursement"] :
    "reviews" in input ? ["category", "proposal"] : ["venmo"];
  const complete = edits.length > 0 && saved === edits.length;

  function reset() {
    setSelected([]);
    setLines(undefined);
    setSaved(0);
    setStarted(false);
    setCatalog(undefined);
    setMessage("");
    if (started && !complete) router.refresh();
  }

  async function run(work: () => Promise<void>) {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setMessage("");
    try {
      await work();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "The operation could not be confirmed.");
    } finally {
      setBusy(false);
      lock.current = false;
    }
  }

  async function preview() {
    const byKey = new Map(catalog?.rows.map(row => [row.key, row]));
    const details = action === "tags" || action === "reimbursement" ? await previewDetails(picked, action) : undefined;
    const changes: BulkLine[] = [];
    for (const item of picked) {
      const { label } = item;
      if (item.kind === "venmo" && treatment) {
        changes.push({ label, ...venmoChange(item.payment, treatment, category) });
      } else if (item.kind === "review" && action === "proposal") {
        changes.push({ label, ...proposalChange(item.review, decision, note.trim()) });
      } else if (item.kind === "transaction" && (action === "tags" || action === "reimbursement")) {
        const snapshot = details?.get(item.key);
        const reason = action === "tags" ? "Needs a verified monthly editor" : "Needs a new, eligible charge and space in tracking";
        const result = !snapshot ? { summary: reason } : !sameSelection(item.tx, snapshot)
          ? { summary: "Transaction changed. Reload first." } : detailChange(snapshot, action, tags.trim());
        changes.push({ label, ...result });
      } else if (action === "category" && item.kind !== "venmo") {
        const key = item.kind === "transaction" ? item.tx.key : item.review.transaction?.key;
        const row = key ? byKey.get(key) : undefined;
        const expected = item.kind === "transaction" ? item.tx : item.review;
        const verified = row && row.date === expected.date && row.merchant.trim() === expected.merchant.trim() &&
          row.amountMinor === expected.amountMinor && (item.kind !== "review" || row.identity?.transactionId === item.key);
        changes.push({ label, ...categoryChange(verified ? row : undefined, category) });
      }
    }
    setLines(changes);
  }

  async function save() {
    setStarted(true);
    pause.current = false;
    await saveBatch(edits, saved, edit => {
      if (pause.current) throw Error("Batch paused. Continue here or refresh to review the saved rows.");
      return saveWorkbookEdit(edit);
    }, setSaved);
    router.refresh();
  }

  if (!items.length && !lines) return null;
  return <details className="my-3 min-w-0 rounded-xl border p-3 text-sm">
    <summary className="cursor-pointer font-semibold">{"transactions" in input ? "Bulk edit transactions" : "Review in bulk"}</summary>
    <div className="mt-3 grid min-w-0 gap-3">
      {!lines ? <fieldset disabled={busy} className="grid min-w-0 gap-3">
        {action === "venmo" ? <>
          <label className="grid gap-1">Treatment
            <select value={treatment} className="account-action" onChange={e => {
              setTreatment(e.target.value as Treatment | ""); setSelected([]); setMessage("");
            }}>
              <option value="">Choose a treatment</option>
              {["Spending", "Other receipt", "Transfer", "Already counted"].map(t => <option key={t}>{t}</option>)}
            </select>
          </label>
          <p>Only compatible payments are listed. Resolve reimbursement links and partial receipts individually.</p>
        </> : <label className="grid gap-1">Action
          <select className="account-action" value={action} onChange={e => { setAction(e.target.value as Action); setMessage(""); }}>
            {allActions.map(value => <option key={value} value={value}>{actions[value]}</option>)}
          </select>
        </label>}
        {needsCategory && (options ? <div className="grid gap-2 sm:grid-cols-2">
          <CategoryFields categories={options} choice={category} onChange={setCategory} required />
        </div> : <button className="account-action justify-self-start" onClick={() => run(async () => {
          setCatalog(await loadCategoryPreview());
        })}>Load categories</button>)}
        {action === "tags" && <label className="grid gap-1">New tags, replacing existing tags
          <input className="account-action" value={tags} maxLength={250} onChange={e => setTags(e.target.value)} />
        </label>}
        {action === "proposal" && <>
          <p>Proposals record a decision for follow-up. Assign a category to change a transaction directly.</p>
          <label className="grid gap-1">Decision
            <select className="account-action" value={decision} onChange={e => {
              if (isDecision(e.target.value)) setDecision(e.target.value);
            }}>
              <option value="approve">Approve</option><option value="edit">Suggest edit</option>
              <option value="dismiss">Dismiss</option><option value="defer">Defer</option>
            </select>
          </label>
          <label className="grid gap-1">Note for each proposal
            <input className="account-action" value={note} maxLength={500} onChange={e => setNote(e.target.value)} />
          </label>
        </>}
        <div className="flex flex-wrap items-center gap-3">
          <span>{picked.length} selected · up to {limit} per batch</span>
          <button className="underline" onClick={() => setSelected(eligible.slice(0, limit).map(i => i.key))}>
            {eligible.length > limit ? "Select first " + limit : "Select all listed"}
          </button>
          <button className="underline" onClick={() => setSelected([])}>Clear</button>
        </div>
        <div className="grid max-h-64 gap-2 overflow-auto">
          {eligible.map(item => <label className="flex items-start gap-2 break-words" key={item.key}>
            <input type="checkbox" className="mt-1" checked={selected.includes(item.key)}
              disabled={picked.length >= limit && !selected.includes(item.key)}
              onChange={event => setSelected(event.target.checked ? [...selected, item.key] : selected.filter(id => id !== item.key))} />
            <span className="min-w-0">{item.label}</span>
          </label>)}
        </div>
        <button className="account-action justify-self-start" onClick={() => run(preview)}
          disabled={!picked.length || picked.length > limit || (needsCategory && (!options || !category.category)) ||
            (action === "tags" && !tags.trim()) || (action === "proposal" && decision === "edit" && !note.trim())}>
          {busy ? "Checking…" : "Preview changes"}
        </button>
      </fieldset> : <>
        <strong aria-live="polite">{edits.length} changes · {lines.length - edits.length} skipped · {saved} confirmed</strong>
        <ul className="grid gap-2">
          {lines.map(({ edit, label, summary }, i) => <li key={i} className="break-words">
            {label}<br /><strong>{!edit ? "Skipped" : edits.indexOf(edit) < saved ? "Saved" : "Pending"}</strong> · {summary}
          </li>)}
        </ul>
        <p>Keep this page open while saving. Changes save individually. A failure stops the batch and leaves confirmed changes in place.</p>
        <div className="flex flex-wrap gap-3">
          {!complete && !!edits.length && <button disabled={busy} className="account-action account-action--primary"
            onClick={() => run(save)}>{busy ? "Saving…" : started ? "Retry unconfirmed changes" : "Confirm changes"}</button>}
          {busy && started && !complete && <button className="underline" onClick={() => {
            pause.current = true;
            setMessage("Pausing after the current save.");
          }}>Pause</button>}
          <button className="underline" disabled={busy} onClick={() => {
            if (started) reset();
            else { setLines(undefined); setMessage(""); }
          }}>{complete ? "Done" : started ? "Stop and refresh" : "Back"}</button>
        </div>
      </>}
      <p role="status" className="empty:sr-only">{message || (complete ? "All changes confirmed." : "")}</p>
    </div>
  </details>;
}
