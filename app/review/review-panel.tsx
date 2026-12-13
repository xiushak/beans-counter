"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState, useTransition, type FormEvent } from "react";
import type { ReviewItem, ReviewQueue } from "@/lib/review/queue";
import { SaveError, saveWorkbookEdit } from "@/lib/workbook/save";
import { MerchantRuleEditor } from "./merchant-rule-editor";

const money = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });

export function ReviewPanel({ queue }: { queue: ReviewQueue }) {
  const router = useRouter();
  const [refreshing, startRefresh] = useTransition();
  const [ruleDraft, setRuleDraft] = useState({ merchant: "", version: 0 });
  const [view, setView] = useState("pending");
  const [reason, setReason] = useState("");
  const [query, setQuery] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [message, setMessage] = useState("");
  const inFlight = useRef(false);
  const lastRequest = useRef<{ fingerprint: string; id: string } | null>(null);

  const hasJournal = queue.decisionHistory === "available";
  const totalRecorded = queue.items.filter((item) => item.recordedDecision).length;
  const reasons = [...new Set(queue.items.map((item) => item.reason))].filter(Boolean).sort();
  const searchText = query.trim().toLowerCase();
  const items = queue.items.filter((item) => (!hasJournal || view === "all" ||
    (view === "recorded" ? Boolean(item.recordedDecision) : !item.recordedDecision)) && (!reason || item.reason === reason) &&
    (!searchText || item.merchant.toLowerCase().includes(searchText)));
  const canRecord = queue.canRecord;

  async function record(event: FormEvent<HTMLFormElement>, item: ReviewItem) {
    event.preventDefault();
    if (!canRecord || !item.canPropose || inFlight.current) return;
    const form = event.currentTarget;
    const data = new FormData(form);
    const note = String(data.get("note") ?? "").trim();
    const decision = String(data.get("decision") ?? "");
    if (decision !== "approve" && decision !== "edit" && decision !== "dismiss" && decision !== "defer") return;
    if (decision === "edit" && !note) {
      const input = form.elements.namedItem("note") as HTMLTextAreaElement;
      input.setCustomValidity("Describe the proposed edit.");
      input.reportValidity();
      return;
    }
    const { transactionId, dateSerial, merchant, amountMinor, alertStatus, reason } = item;
    const payload = { transactionId, expected: { dateSerial, merchant, amountMinor, alertStatus, reason }, decision, note } as const;
    const fingerprint = JSON.stringify(payload);
    if (lastRequest.current?.fingerprint !== fingerprint) lastRequest.current = { fingerprint, id: crypto.randomUUID() };

    inFlight.current = true;
    setSubmitting(true);
    try {
      await saveWorkbookEdit({ requestId: lastRequest.current.id, type: "review.decide", payload });
      lastRequest.current = null;
      form.reset();
      setMessage("Review decision saved.");
      startRefresh(() => router.refresh());
    } catch (error) {
      setMessage(error instanceof SaveError ? error.message : "The save was not confirmed. Retry the same decision.");
    } finally {
      inFlight.current = false;
      setSubmitting(false);
    }
  }

  return (
    <>
      {queue.ruleEditor && <MerchantRuleEditor key={ruleDraft.version} editor={queue.ruleEditor} merchantDraft={ruleDraft.merchant} />}
      <section className="report-panel">
        <div className="flex flex-wrap justify-between gap-3 items-baseline">
          <h2>Workbook review queue</h2>
        </div>
        <p className="report-panel__description">{queue.source === "fixture" && "Sample workbook · "}{queue.items.length} items{hasJournal && ` · ${queue.items.length - totalRecorded} awaiting a decision`}</p>
        {queue.source === "sheets" && !canRecord && (
          <p className="panel-empty mb-3">
            <Link className="underline" href="/settings" prefetch={false}>Set up workbook editing</Link> to record review proposals.
          </p>
        )}
        <button type="button" className="account-action mb-3" disabled={refreshing}
          onClick={() => startRefresh(() => router.refresh())}>{refreshing ? "Refreshing…" : "Refresh queue"}</button>
        {queue.items.length > 0 && (
          <div className="flex flex-wrap gap-3 mb-4">
            {hasJournal && <label className="grid gap-1 text-sm font-semibold">Decision status
              <select className="account-action" value={view} onChange={(event) => setView(event.target.value)}>
                <option value="pending">Awaiting decision</option><option value="recorded">Recorded proposals</option><option value="all">All queue items</option>
              </select>
            </label>}
            <label className="grid gap-1 text-sm font-semibold">Reason
              <select className="account-action" value={reason} onChange={(event) => setReason(event.target.value)}>
                <option value="">All reasons</option>{reasons.map((value) => <option key={value}>{value}</option>)}
              </select>
            </label>
            <label className="grid gap-1 text-sm font-semibold">Merchant
              <input type="search" className="account-action" placeholder="Search merchants" value={query} onChange={(event) => setQuery(event.target.value)} />
            </label>
          </div>
        )}
        <p role="status" className="mb-3 text-sm">{submitting ? "Submitting decision…" : message}</p>
        {items.length ? <div className="grid gap-3">
          {items.map((item, index) => (
            <details key={JSON.stringify([item.transactionId, item.dateSerial, item.merchant, item.amountMinor, item.reason, index])} className="contributions">
              <summary className="contributions__summary">
                <span className="break-words">{item.merchant || "Unlabeled transaction"}<small className="block font-normal">{item.date} · {item.reason || "Review needed"}{item.recordedDecision && ` · ${item.recordedDecision.decision} recorded`}</small></span>
                <span>{money.format(item.amountMinor / 100)}</span><span aria-hidden="true" className="contributions__chevron" />
              </summary>
              <div className="px-3 py-4 grid gap-3 text-sm">
                {item.recordedDecision && <div><strong>Recorded proposal</strong>
                  <p className="capitalize">{item.recordedDecision.decision} · <time dateTime={item.recordedDecision.decidedAt}>{item.recordedDecision.decidedAt.slice(0, 10)}</time></p>
                  {item.recordedDecision.note && <p className="whitespace-pre-wrap break-words">{item.recordedDecision.note}</p>}
                </div>}
                <div><strong>Alert status</strong><p>{item.alertStatus || "Unavailable"}</p></div>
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
                {canRecord && (!item.canPropose ? <p className="panel-empty">This item needs a unique transaction ID before it can be reviewed here.</p> :
                  <form className="grid gap-2 max-w-lg" onSubmit={(event) => void record(event, item)}>
                    <p>Record a proposal for follow-up. The workbook transaction stays in the queue until its review condition clears.</p>
                    <label className="grid gap-1 font-semibold">Decision
                      <select name="decision" className="account-action" aria-label={`Decision for ${item.merchant}`}
                        onChange={(event) => (event.currentTarget.form?.elements.namedItem("note") as HTMLTextAreaElement | null)?.setCustomValidity("")}>
                        <option value="approve">Approve</option><option value="edit">Suggest an edit</option>
                        <option value="dismiss">Dismiss</option><option value="defer">Defer</option>
                      </select>
                    </label>
                    <label className="grid gap-1 font-semibold">Note or proposed edit
                      <textarea name="note" className="rounded border p-2" maxLength={500} rows={2}
                        onInput={(event) => event.currentTarget.setCustomValidity("")} />
                    </label>
                    <button type="submit" className="account-action justify-self-start" disabled={submitting || refreshing}>Submit proposal</button>
                  </form>)}
              </div>
            </details>
          ))}
        </div> : <p className="panel-empty">{queue.items.length ? "No items match these filters." : "No transactions need review."}</p>}
      </section>
    </>
  );
}
