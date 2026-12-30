"use client";

import { useState, useTransition } from "react";
import { subscriptionDraft } from "@/app/subscriptions/actions";
import { ScheduleForm } from "@/components/schedule-form";
import { TransactionSaveStatus } from "./save-status";
import { useTransactionWrite } from "./use-transaction-write";
import styles from "@/app/subscriptions/subscriptions.module.css";

type Draft = Awaited<ReturnType<typeof subscriptionDraft>>;

export function CreateSubscription({ transactionKey, onSaved }: { transactionKey: string; onSaved: () => void }) {
  const [draft, setDraft] = useState<Draft>();
  const [loading, start] = useTransition();
  const { write, busy, feedback, setFeedback } = useTransactionWrite();

  function load() {
    setFeedback(null);
    start(async () => {
      try {
        setDraft(await subscriptionDraft(transactionKey));
      } catch {
        setDraft(null);
      }
    });
  }

  return <div className={styles.panel}>
    <details onToggle={event => {
      if (event.currentTarget.open && draft === undefined && !loading) load();
    }}>
      <summary>{draft?.kind === "linked" || feedback?.receiptId ? "Subscription" : "Create subscription"}</summary>
      {loading && <p role="status">Checking schedule…</p>}
      {!loading && draft === null && <p>This payment could not be verified. <button type="button" onClick={load}>Retry</button></p>}
      {draft?.kind === "setup" && <p><a href="/settings">Prepare edit tabs in Settings</a> to create subscriptions.</p>}
      {draft?.kind === "linked" && <p>Already linked to <a href={"/subscriptions#schedule-" + draft.key}>{draft.name}</a>.</p>}
      {draft?.kind === "ready" && !feedback?.receiptId && <>
        <p>{draft.sample ? "Sample preview only. " : ""}Confirm the next payment date. This payment will be linked to the schedule.</p>
        <fieldset disabled={loading || busy || feedback?.conflict}>
          <ScheduleForm source={draft.source} cards={draft.cards} revision={draft.revision} save={async payload => {
            if (draft.sample) {
              setFeedback({ message: "Preview only. Sample transactions are read-only." });
              return false;
            }
            const saved = await write({ type: "subscription.change", payload }, "Subscription created and payment linked.");
            if (saved) onSaved();
            return !!saved;
          }} />
        </fieldset>
      </>}
      <TransactionSaveStatus feedback={feedback} />
      {feedback?.conflict && <button type="button" onClick={load}>Reload schedule</button>}
      {(feedback?.receiptId || draft === null || feedback?.conflict) && <a href="/subscriptions">View subscriptions</a>}
    </details>
  </div>;
}
