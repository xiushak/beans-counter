"use client";

import { BulkEditor } from "@/components/bulk-editor";

import { ThemeImage } from "@/lib/themes/provider";
import { BeansproutLine } from "@/lib/delights/beansprout-line";
import { ReviewDetective } from "@/lib/delights/contextual/review-detective";
import { celebrateConfirmedSave } from "@/lib/delights/contextual/receipts";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState, useTransition, type FormEvent } from "react";
import { TransactionOptions } from "@/components/transactions/transaction-dialog";
import { RefundLinks } from "@/components/transactions/refund-links";
import { TransactionCategory, TransactionTimestamp } from "@/components/transactions/transaction-metadata";
import { isDecision, reviewSnapshot, reviewTransactionKey, type DecisionKind, type ReviewItem, type ReviewQueue } from "@/lib/review/queue";
import { SaveError, saveWorkbookEdit } from "@/lib/workbook/save";
import type { WorkbookEdit } from "@/lib/workbook/schema";
import { MerchantRuleEditor } from "./merchant-rule-editor";
import styles from "./review-panel.module.css";

const money = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });
type ReviewEdit = Extract<WorkbookEdit, { type: "review.decide" }>;
type ReviewDraft = { decision: DecisionKind; note: string; pending: Record<string, ReviewEdit> };
const emptyDraft: ReviewDraft = { decision: "approve", note: "", pending: {} };

export function ReviewPanel({ queue }: { queue: ReviewQueue }) {
  const router = useRouter();
  const [refreshing, startRefresh] = useTransition();
  const [ruleDraft, setRuleDraft] = useState({ merchant: "", version: 0 });
  const [view, setView] = useState("pending");
  const [reason, setReason] = useState("");
  const [query, setQuery] = useState("");
  const [drafts, setDrafts] = useState<Record<string, ReviewDraft>>({});
  const [submitting, setSubmitting] = useState<string | null>(null);
  const [message, setMessage] = useState("");
  const [detecting, setDetecting] = useState<string | null>(null);
  const inFlight = useRef(false);

  const refreshButton = (
    <button type="button" className="account-action justify-self-start" disabled={refreshing || submitting !== null}
      onClick={() => startRefresh(() => router.refresh())}>{refreshing ? "Refreshing…" : "Refresh queue"}</button>
  );

  if (queue.status === "unavailable") {
    return (
      <section className={`report-panel ${styles.queue}`}>
        <h2 id="card-review">Review queue unavailable</h2>
        <p className="report-panel__description">The workbook queue could not be read. <Link className="underline" href="/" prefetch={false}>Check your Google Sheets connection</Link>.</p>
        {refreshButton}
      </section>
    );
  }

  const hasJournal = queue.decisionHistory === "available";
  const totalRecorded = queue.items.filter((item) => item.recordedDecision).length;
  const reasons = [...new Set(queue.items.map((item) => item.reason))].filter(Boolean).sort();
  const activeReason = reasons.includes(reason) ? reason : "";
  const searchText = query.trim().toLowerCase();
  const keyCounts = new Map<string, number>();
  const items = queue.items.map((item) => {
    const itemKey = JSON.stringify([item.transactionId, reviewSnapshot(item)]);
    const occurrence = keyCounts.get(itemKey) ?? 0;
    keyCounts.set(itemKey, occurrence + 1);
    const draft = drafts[itemKey] ?? emptyDraft;
    const hasPending = Object.keys(draft.pending).length > 0;
    return { item, itemKey, key: JSON.stringify([itemKey, occurrence]), draft, hasPending, transactionKey: reviewTransactionKey(item) };
  }).filter(({ item, hasPending }) => (!hasJournal || view === "all" ||
    (view === "recorded" ? Boolean(item.recordedDecision) : !item.recordedDecision || hasPending)) &&
    (!activeReason || item.reason === activeReason) && (!searchText || item.merchant.toLowerCase().includes(searchText)));
  const canRecord = queue.canRecord;
  const showPeek = items.some(({ item }) => !item.recordedDecision);
  const caughtUp = queue.items.length === 0 || (
    hasJournal && view === "pending" && totalRecorded === queue.items.length && !activeReason && !searchText
  );

  function updateDraft(itemKey: string, update: (draft: ReviewDraft) => ReviewDraft) {
    setDrafts((current) => ({ ...current, [itemKey]: update(current[itemKey] ?? emptyDraft) }));
  }

  async function record(event: FormEvent<HTMLFormElement>, item: ReviewItem, itemKey: string, draft: ReviewDraft) {
    event.preventDefault();
    const { transactionId, latestDecisionOperationId } = item;
    if (!canRecord || !item.canPropose || latestDecisionOperationId === undefined || refreshing || inFlight.current) return;
    const form = event.currentTarget;
    const { decision } = draft;
    const note = draft.note.trim();
    if (decision === "edit" && !note) {
      const input = form.elements.namedItem("note") as HTMLTextAreaElement;
      input.setCustomValidity("Describe the proposed edit.");
      input.reportValidity();
      return;
    }
    const fingerprint = JSON.stringify([decision, note]);
    const edit: ReviewEdit = draft.pending[fingerprint] ?? {
      requestId: crypto.randomUUID(), type: "review.decide",
      payload: { transactionId, expected: reviewSnapshot(item), expectedLatestOperationId: latestDecisionOperationId, decision, note },
    };

    inFlight.current = true;
    setSubmitting(itemKey);
    try {
      const receipt = await saveWorkbookEdit(edit);
      celebrateConfirmedSave({ kind: "review", id: receipt.id });
      updateDraft(itemKey, (current) => {
        const pending = { ...current.pending };
        delete pending[fingerprint];
        const remaining = Object.values(pending).at(-1)?.payload;
        return { decision: remaining?.decision ?? "approve", note: remaining?.note ?? "", pending };
      });
      setMessage("Review decision saved.");
      startRefresh(() => router.refresh());
    } catch (error) {
      if (error instanceof SaveError && error.status === 409) {
        // The server checks for an existing receipt before rejecting a stale proposal.
        updateDraft(itemKey, (current) => {
          const pending = { ...current.pending };
          delete pending[fingerprint];
          return { ...current, pending };
        });
      } else if (!(error instanceof SaveError) || error.status >= 500) {
        updateDraft(itemKey, (current) => ({ ...current, pending: { ...current.pending, [fingerprint]: edit } }));
      }
      setMessage(error instanceof SaveError ? error.message : "The save was not confirmed. Retry the same decision.");
    } finally {
      inFlight.current = false;
      setSubmitting(null);
    }
  }

  return (
    <>
      {queue.ruleEditor && <MerchantRuleEditor key={ruleDraft.version} editor={queue.ruleEditor} merchantDraft={ruleDraft.merchant} />}
      <section className={`report-panel ${styles.queue}`}>
        <div className={styles.queueHeading}>
          <div>
            <h2 id="card-review">Transaction review queue</h2>
            <p className="report-panel__description">{queue.source === "fixture" && "Sample workbook · "}{queue.items.length} items{hasJournal && ` · ${queue.items.length - totalRecorded} awaiting a decision`}</p>
          </div>
          {showPeek && (
            <div className={styles.peek} aria-hidden="true">
              <ThemeImage art="side-eye" alt="" width={240} height={219} />
            </div>
          )}
        </div>
        {queue.source === "sheets" && !canRecord && (
          <p className="panel-empty">
            <Link className="underline" href="/settings" prefetch={false}>Set up workbook editing</Link> to record review proposals.
          </p>
        )}
        {refreshButton}
        {queue.items.length > 0 && (
          <div className={styles.filters}>
            {hasJournal && <label className="grid gap-1 text-sm font-semibold">Decision status
              <select className="account-action" value={view} onChange={(event) => setView(event.target.value)}>
                <option value="pending">Awaiting decision</option><option value="recorded">Recorded proposals</option><option value="all">All queue items</option>
              </select>
            </label>}
            <label className="grid gap-1 text-sm font-semibold">Reason
              <select className="account-action" value={activeReason} onChange={(event) => setReason(event.target.value)}>
                <option value="">All reasons</option>{reasons.map((value) => <option key={value}>{value}</option>)}
              </select>
            </label>
            <label className="grid gap-1 text-sm font-semibold">Merchant
              <input type="search" className="account-action" placeholder="Search merchants" value={query} onChange={(event) => setQuery(event.target.value)} />
            </label>
          </div>
        )}
        <p role="status" className="text-sm empty:sr-only">{submitting !== null ? "Submitting decision…" : message}</p>
        {canRecord && <BulkEditor reviews={items.filter(row => !row.hasPending).map(row => row.item)} />}
        {items.length ? <div className={styles.items}>
          {items.map(({ item, itemKey, key, draft, hasPending, transactionKey }) => (
            <details key={key} className="contributions" onToggle={event => {
              if (event.currentTarget.open) setDetecting(key);
              else setDetecting(current => current === key ? null : current);
            }}>
              <summary className="contributions__summary">
                <span className="break-words">
                  {item.merchant || "Unlabeled transaction"}
                  <small className="block font-normal">
                    <TransactionTimestamp date={item.date} timeEt={item.transaction?.timeEt} /> · {item.reason || "Review needed"}
                    {item.recordedDecision && ` · ${item.recordedDecision.decision} recorded`}
                  </small>
                  {item.transaction && <small className="block font-normal">
                    <TransactionCategory category={item.transaction.category} subcategory={item.transaction.subcategory} />
                  </small>}
                </span>
                <span>{money.format(item.amountMinor / 100)}</span><span aria-hidden="true" className="contributions__chevron" />
              </summary>
              <div className={styles.body}>
                {detecting === key && <ReviewDetective />}
                {item.recordedDecision && <div><strong>Recorded proposal</strong>
                  <p className="capitalize">{item.recordedDecision.decision} · <time dateTime={item.recordedDecision.decidedAt}>{item.recordedDecision.decidedAt.slice(0, 10)}</time></p>
                  {item.recordedDecision.note && <p className="whitespace-pre-wrap break-words">{item.recordedDecision.note}</p>}
                </div>}
                <div><strong>Alert status</strong><p>{item.alertStatus || "Unavailable"}</p></div>
                <RefundLinks links={item.refundLinks} />
                <div><strong>Evidence</strong>
                  <p className="flex flex-wrap gap-x-4">
                    {item.sourceUrl && <a className="underline" href={item.sourceUrl} target="_blank" rel="noopener noreferrer">Open workbook row</a>}
                    {item.emailUrl && <a className="underline" href={item.emailUrl} target="_blank" rel="noopener noreferrer">Open source in Gmail</a>}
                    {!item.sourceUrl && !item.emailUrl && "No verified source links available."}
                  </p>
                </div>
                {queue.ruleEditor?.canAdd && item.merchant.trim() && <button type="button" className="account-action justify-self-start"
                  onClick={() => {
                    setRuleDraft((draft) => ({ merchant: item.merchant, version: draft.version + 1 }));
                    document.getElementById("merchant-rules")?.scrollIntoView();
                  }}>Create rule for this merchant</button>}
                <div className="grid justify-items-start gap-1">
                  {transactionKey ? <>
                    <TransactionOptions transactionKey={transactionKey} merchant={item.merchant} label={item.refundReview ? "Match refund" : "Categorize"} />
                    <p>Assign a category or subcategory, or create a new one in transaction details.</p>
                  </> : <>
                    <button type="button" className="account-action" disabled>Categorize</button>
                    <p>This review item has no usable transaction reference. Check its workbook row before categorizing.</p>
                  </>}
                </div>
                {canRecord && !item.refundReview && (!item.canPropose ? <p className="panel-empty">This item needs a unique transaction ID before it can be reviewed here.</p> :
                  <form className="grid gap-3 max-w-lg" onSubmit={(event) => void record(event, item, itemKey, draft)}>
                    <p>Record a proposal for follow-up. The workbook transaction stays in the queue until its review condition clears.</p>
                    {hasPending && <p>A save is unconfirmed. Submit the same decision and note to check it.</p>}
                    <label className="grid gap-1 font-semibold">Decision
                      <select name="decision" className="account-action" aria-label={`Decision for ${item.merchant}`}
                        value={draft.decision} disabled={submitting === itemKey}
                        onChange={(event) => {
                          (event.currentTarget.form?.elements.namedItem("note") as HTMLTextAreaElement | null)?.setCustomValidity("");
                          const { value } = event.currentTarget;
                          if (isDecision(value)) updateDraft(itemKey, (current) => ({ ...current, decision: value }));
                        }}>
                        <option value="approve">Approve</option><option value="edit">Suggest an edit</option>
                        <option value="dismiss">Dismiss</option><option value="defer">Defer</option>
                      </select>
                    </label>
                    <label className="grid gap-1 font-semibold">Note or proposed edit
                      <textarea name="note" className="rounded border p-2" maxLength={500} rows={2}
                        value={draft.note} disabled={submitting === itemKey}
                        onChange={(event) => {
                          event.currentTarget.setCustomValidity("");
                          const { value } = event.currentTarget;
                          updateDraft(itemKey, (current) => ({ ...current, note: value }));
                        }} />
                    </label>
                    <button type="submit" className="account-action account-action--primary justify-self-start" disabled={submitting !== null || refreshing}>Submit proposal</button>
                  </form>)}
              </div>
            </details>
          ))}
        </div> : caughtUp ? (
          <div className={`review-empty ${styles.nap}`}>
            <ThemeImage art="nap" alt="Beansprout napping belly-up in her cardboard tray" width={480} height={270} />
            <div>
              <p className="review-empty__title">{queue.items.length ? "All decisions recorded" : "No card transactions need review"}</p>
              <p className="panel-empty"><BeansproutLine scene="caughtUp" /> — Beansprout</p>
            </div>
          </div>
        ) : <p className="panel-empty">No items match these filters. <BeansproutLine scene="noMatches" /></p>}
      </section>
    </>
  );
}
