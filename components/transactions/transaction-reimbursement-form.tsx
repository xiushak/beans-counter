import { useState, type FormEvent } from "react";
import { displayAmount } from "@/lib/format";
import { isReimbursementAmount, reimbursementBalance } from "@/lib/transactions/reimbursement-data";
import type { TransactionDetail } from "@/lib/transactions/types";
import styles from "@/app/transactions/transactions.module.css";
import { TransactionSaveStatus } from "./save-status";
import { useTransactionWrite } from "./use-transaction-write";

type Reimbursement = NonNullable<TransactionDetail["reimbursement"]>;
type Draft = { base: Reimbursement; enabled: boolean; expected: string; received: string };

function toInput(amountMinor: number | null) {
  return amountMinor === null ? "" : (amountMinor / 100).toFixed(2);
}

function parseMinor(value: string) {
  const match = /^(\d+)(?:\.(\d{1,2}))?$/.exec(value.trim());
  if (!match) return null;
  const minor = Number(match[1]) * 100 + Number((match[2] ?? "").padEnd(2, "0"));
  return isReimbursementAmount(minor) ? minor : null;
}

export function TransactionReimbursementForm({ reimbursement, chargeMinor, onSaved }: {
  reimbursement: Reimbursement;
  chargeMinor: number;
  onSaved: () => void;
}) {
  const [confirmed, setConfirmed] = useState<{ previousRevision: string; value: Reimbursement }>();
  const [draft, setDraft] = useState<Draft>();
  const saved = confirmed?.previousRevision === reimbursement.revision ? confirmed.value : reimbursement;
  const fields = draft ?? {
    base: saved, enabled: saved.expectedMinor !== null, expected: toInput(saved.expectedMinor), received: toInput(saved.receivedMinor),
  };
  const { base, enabled, expected, received } = fields;
  const { write, busy, feedback, setFeedback } = useTransactionWrite();
  const expectedMinor = enabled ? parseMinor(expected) : null;
  const receivedMinor = enabled && received.trim() ? parseMinor(received) : 0;
  const changed = expectedMinor !== base.expectedMinor ||
    (enabled && receivedMinor !== (base.receivedMinor ?? 0));
  const valid = !enabled || (expectedMinor !== null && expectedMinor > 0 && expectedMinor <= chargeMinor &&
    receivedMinor !== null && receivedMinor <= chargeMinor);
  const balance = valid && expectedMinor !== null && receivedMinor !== null
    ? reimbursementBalance(chargeMinor, expectedMinor, receivedMinor)
    : null;

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!changed) return;
    if (!valid || receivedMinor === null) {
      setFeedback({ message: "Enter a positive expected amount and a received amount up to the original charge." });
      return;
    }
    const receipt = await write({
      type: "transaction.reimbursement.set",
      payload: { transactionId: reimbursement.transactionId, expectedMinor, receivedMinor, expectedRevision: base.revision },
    }, enabled ? "Reimbursement saved." : "Reimbursement override cleared.");
    if (receipt) {
      setConfirmed({
        previousRevision: reimbursement.revision,
        value: { ...base, expectedMinor, receivedMinor, revision: receipt.id },
      });
      setDraft(undefined);
      onSaved();
    }
  }

  return (
    <>
      <form className={styles.editor} onSubmit={submit}>
        <fieldset disabled={busy}>
          <label className="col-span-full !flex flex-row items-center gap-2">
            <input className="!size-4 !min-h-0 accent-[var(--accent)]" type="checkbox" checked={enabled}
              onChange={(event) => setDraft({ ...fields, enabled: event.target.checked })} />
            Expect reimbursement
          </label>
          {enabled && (
            <>
              <label>Expected back (USD)
                <input value={expected} required inputMode="decimal" maxLength={16}
                  onChange={(event) => setDraft({ ...fields, expected: event.target.value })} />
              </label>
              <label>Received (USD)
                <input value={received} inputMode="decimal" maxLength={16} placeholder="0.00"
                  onChange={(event) => setDraft({ ...fields, received: event.target.value })} />
              </label>
              {balance && (
                <div className={`${styles.muted} col-span-full`}>
                  Still owed {displayAmount(balance.owed)} · Net paid {displayAmount(balance.net)}
                </div>
              )}
            </>
          )}
          <button className={styles.primary} type="submit" disabled={!changed}>{busy ? "Saving…" : "Save reimbursement"}</button>
        </fieldset>
      </form>
      {!enabled && base.expectedMinor !== null && <p className={styles.muted}>Clearing these amounts restores any linked workbook balance.</p>}
      <TransactionSaveStatus feedback={feedback} />
    </>
  );
}
