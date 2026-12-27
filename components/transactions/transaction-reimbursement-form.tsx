import { ReceiptPicker } from "./receipt-picker";
import { useState, type FormEvent } from "react";
import { displayAmount } from "@/lib/format";
import { updateTransactionDraft, type TransactionDraft } from "@/lib/transactions/draft";
import {
  isReimbursementAmount, reimbursementBalance, reimbursementSnapshot, sameReimbursementSnapshot, transactionReimbursement,
} from "@/lib/transactions/reimbursement-data";
import type { TransactionDetail } from "@/lib/transactions/types";
import styles from "@/app/transactions/transactions.module.css";
import { TransactionSaveStatus } from "./save-status";
import { useTransactionWrite } from "./use-transaction-write";

type Reimbursement = NonNullable<TransactionDetail["reimbursement"]>;
type Fields = { allocated: string; creditId: string; enabled: boolean; expected: string; received: string };

function toInput(amountMinor: number | null) {
  return amountMinor === null ? "" : (amountMinor / 100).toFixed(2);
}

function parseMinor(value: string) {
  const match = /^(\d+)(?:\.(\d{1,2}))?$/.exec(value.trim());
  if (!match) return null;
  const minor = Number(match[1]) * 100 + Number((match[2] ?? "").padEnd(2, "0"));
  return isReimbursementAmount(minor) ? minor : null;
}

function savedFields(base: Reimbursement): Fields {
  return { allocated: toInput(base.allocatedMinor ?? null), creditId: base.creditId ?? "", enabled: (base.expectedMinor ?? 0) > 0, expected: toInput(base.expectedMinor), received: toInput((base.receivedMinor ?? 0) - (base.allocatedMinor ?? 0)) };
}

function linkedSnapshot(base: Reimbursement) {
  return base.linkedBalance ? reimbursementSnapshot(base.linkedBalance, base.originalMinor) : null;
}

export function ReimbursementAmounts({ reimbursement }: { reimbursement: Reimbursement }) {
  const amounts = [
    ["Expected back", reimbursement.expectedMinor], ["Received", reimbursement.receivedMinor],
    ["Still owed", reimbursement.owedMinor], ["Net paid", reimbursement.netMinor],
  ] as const;
  if (amounts.every(([, amount]) => amount === null)) return null;
  return (
    <dl className={styles.details}>
      {amounts.map(([label, amount]) => amount === null ? null : (
        <div key={label}><dt>{label}</dt><dd>{displayAmount(amount)}</dd></div>
      ))}
    </dl>
  );
}

export function TransactionReimbursementForm({ reimbursement, onSaved, onReload }: {
  reimbursement: Reimbursement;
  onSaved: () => void;
  onReload?: () => void;
}) {
  const [confirmed, setConfirmed] = useState<{ previous: Reimbursement; value: Reimbursement }>();
  const [draft, setDraft] = useState<TransactionDraft<Reimbursement, Fields>>();
  const saved = confirmed?.previous === reimbursement ? confirmed.value : reimbursement;
  const base = draft?.base ?? saved;
  const fields = draft?.values ?? savedFields(saved);
  const { enabled, expected, received, creditId } = fields;
  const { write, busy, feedback, setFeedback } = useTransactionWrite();
  const stale = !!draft && (base.revision !== saved.revision || !sameReimbursementSnapshot(base, saved) ||
    !sameReimbursementSnapshot(linkedSnapshot(base), linkedSnapshot(saved)));
  const conflict = stale || feedback?.conflict;
  const expectedMinor = enabled ? parseMinor(expected) : null;
  const selected = base.credits?.find(c => c.id === creditId);
  const available = selected?.availableMinor ?? 0;
  const allocated = creditId ? parseMinor(fields.allocated) : 0;
  const manual = received.trim() ? parseMinor(received) : 0;
  const receivedMinor = manual === null || allocated === null ? null : manual + allocated;
  const changed = enabled && (allocated !== (base.allocatedMinor ?? 0) || creditId !== (base.creditId ?? "") || expectedMinor !== base.expectedMinor || receivedMinor !== (base.receivedMinor ?? 0));
  const valid = expectedMinor !== null && expectedMinor > 0 && expectedMinor <= base.originalMinor &&
    receivedMinor !== null && receivedMinor <= base.originalMinor &&
    (!creditId || (allocated !== null && allocated > 0 && allocated <= available));
  const preview = changed && valid ? reimbursementBalance(base.originalMinor, expectedMinor, receivedMinor) : null;
  const owedMinor = changed ? preview?.owed ?? null : base.owedMinor;
  const netMinor = changed ? preview?.net ?? null : base.netMinor;

  function update(values: Fields) {
    setDraft(updateTransactionDraft(draft, saved, values, savedFields));
  }

  async function save(expectedMinor: number | null, receivedMinor: number, deleted = false) {
    const receipt = await write({
      type: "transaction.reimbursement.set",
      payload: {
        ...(expectedMinor !== null && selected && allocated ? {
          allocation: { cents: allocated, available, total: -selected.amountMinor },
        } : {}),
        transactionId: base.transactionId, expectedRevision: base.revision,
        expectedBalance: reimbursementSnapshot(base, base.originalMinor),
        expectedLinkedBalance: linkedSnapshot(base),
        ...(deleted ? { deleted } : {}), expectedMinor, receivedMinor, creditId: expectedMinor === null ? null : creditId || null,
      },
    }, deleted ? "Reimbursement deleted from tracking." : expectedMinor === null ? "Reimbursement override cleared." : "Reimbursement saved.");
    if (!receipt) return;

    setConfirmed({
      previous: reimbursement,
      value: { credits: base.credits, ...transactionReimbursement(base.transactionId, base.originalMinor, base.linkedBalance ? [base.linkedBalance] : [], {
        row: 0, deleted, allocatedMinor: expectedMinor && allocated ? allocated : undefined, revision: receipt.id, expectedMinor, receivedMinor, creditId: expectedMinor === null ? undefined : creditId || undefined,
      }, true) },
    });
    setDraft(undefined);
    onSaved();
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!changed || !saved.canEdit || conflict) return;
    if (!valid) {
      setFeedback({ message: "Enter a positive expected amount and a received amount up to the original charge." });
      return;
    }
    void save(expectedMinor, receivedMinor);
  }

  return (
    <>
      {saved.issue === "manual" && <p className={styles.muted}>The manual override exceeds the current charge. Clear it to resume tracking.</p>}
      {(!saved.canEdit || !enabled) && <ReimbursementAmounts reimbursement={saved} />}
      {saved.canEdit && <form className={styles.editor} onSubmit={submit}>
        <fieldset disabled={busy}>
          {(saved.expectedMinor ?? 0) <= 0 && <label className="col-span-full !flex flex-row items-center gap-2">
            <input className="!size-4 !min-h-0 accent-[var(--accent)]" type="checkbox" checked={enabled}
              onChange={(event) => update({ ...fields, enabled: event.target.checked })} />
            Expect reimbursement
          </label>}
          {enabled && (
            <>
              <div className="col-span-full grid min-w-0 gap-2">
                <ReceiptPicker choices={base.credits ?? []} value={creditId} onChange={credit => {
                  const room = Math.max(0, (expectedMinor ?? base.originalMinor) - (manual ?? 0));
                  const amount = credit ? Math.min(credit.availableMinor ?? 0, room) : 0;
                  update({ ...fields, creditId: credit?.id ?? "", allocated: amount ? toInput(amount) : "",
                    expected: expected || (credit ? toInput(amount + (manual ?? 0)) : "") });
                }} />
                {creditId && <label>Allocate from receipt (USD)
                  <input inputMode="decimal" required maxLength={16} value={fields.allocated}
                    onChange={e => update({ ...fields, allocated: e.target.value })} />
                </label>}
                <p className={styles.muted}>{creditId ? selected ?
                  displayAmount(available) + " available including this charge · " +
                  (allocated && allocated > available ? "Over receipt limit" :
                    displayAmount(available - (allocated ?? 0)) + " left for other charges")
                  : "Receipt unavailable. Unlink it or reload."
                  : "Choose a receipt, then allocate the remainder from another charge. Unlinking keeps other payments."}</p>
              </div>
              <label>Expected back (USD)
                <input value={expected} required inputMode="decimal" maxLength={16}
                  onChange={(event) => update({ ...fields, expected: event.target.value })} />
              </label>
              <label>Other payments (USD)
                <input value={received} inputMode="decimal" maxLength={16} placeholder="0.00"
                  onChange={(event) => update({ ...fields, received: event.target.value })} />
              </label>
              {(owedMinor !== null || netMinor !== null) && <div className={`${styles.muted} col-span-full`}>
                {receivedMinor !== null && `Received ${displayAmount(receivedMinor)} · `}
                {owedMinor !== null && `Still owed ${displayAmount(owedMinor)}`}
                {owedMinor !== null && netMinor !== null && " · "}
                {netMinor !== null && `Net paid ${displayAmount(netMinor)}`}
              </div>}
            </>
          )}
          <button className={styles.primary} type="submit" disabled={!changed || !valid || Boolean(conflict)}>
            {busy ? "Saving…" : "Save reimbursement"}
          </button>
        </fieldset>
      </form>}
      {saved.source !== "none" && (saved.canEdit || saved.canClear) && <div className={styles.editor}>
        <p className={styles.muted}>Remove this reimbursement from totals. The purchase and original payment stay in your history.</p>
        <button className={styles.textLink} type="button" disabled={busy || Boolean(conflict)} onClick={() => {
          if (window.confirm("Delete reimbursement tracking for this purchase?")) void save(null, 0, true);
        }}>Delete reimbursement</button>
      </div>}
      {saved.canClear && <div className={styles.editor}>
        {base.linkedBalance && <p className={styles.muted}>Clearing the override restores the linked workbook balance.</p>}
        <button className={styles.textLink} type="button" disabled={busy || Boolean(conflict)} onClick={() => { void save(null, 0); }}>
          {saved.source === "none" ? "Restore workbook tracking" : "Clear reimbursement override"}
        </button>
      </div>}
      <TransactionSaveStatus feedback={feedback} />
      {stale && <p className={styles.muted} role="status">The saved reimbursement changed while you were editing.</p>}
      {conflict && onReload && <button className="account-action" type="button" disabled={busy} onClick={() => {
        setDraft(undefined);
        setConfirmed(undefined);
        setFeedback(null);
        onReload();
      }}>Discard reimbursement draft and reload</button>}
    </>
  );
}
