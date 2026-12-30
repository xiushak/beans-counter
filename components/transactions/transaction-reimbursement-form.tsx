import { ReceiptPicker } from "./receipt-picker";
import { useState, type FormEvent } from "react";
import { displayAmount } from "@/lib/format";
import type { TransactionDraft } from "@/lib/transactions/draft";
import {
  isReimbursementAmount, reimbursementBalance, reimbursementSnapshot, sameReimbursementSnapshot, sameShares, transactionReimbursement, type ReceiptClaim,
} from "@/lib/transactions/reimbursement-data";
import type { TransactionDetail } from "@/lib/transactions/types";
import styles from "@/app/transactions/transactions.module.css";
import { TransactionSaveStatus } from "./save-status";
import { useTransactionWrite } from "./use-transaction-write";

type Reimbursement = NonNullable<TransactionDetail["reimbursement"]>;
type Fields = {
  links: { creditId: string; amount: string }[];
  enabled: boolean;
  expected: string;
  received: string;
};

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
  const allocated = base.allocations.reduce((sum, link) => sum + link.cents, 0);
  return {
    links: base.allocations.map(({ creditId, cents }) => ({ creditId, amount: toInput(cents) })),
    enabled: (base.expectedMinor ?? 0) > 0,
    expected: toInput(base.expectedMinor),
    received: toInput((base.receivedMinor ?? 0) - allocated),
  };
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
  const { enabled, expected, received, links } = fields;
  const { write, busy, feedback, setFeedback } = useTransactionWrite();
  const stale = !!draft && (base.revision !== saved.revision || !sameShares(base.allocations, saved.allocations) || !sameReimbursementSnapshot(base, saved) ||
    !sameReimbursementSnapshot(linkedSnapshot(base), linkedSnapshot(saved)));
  const conflict = stale || feedback?.conflict;
  const expectedMinor = enabled ? parseMinor(expected) : null;
  const choices = new Map(base.credits?.map(c => [c.id, c]));
  const selected = new Set(links.map(l => l.creditId));
  const claims: ReceiptClaim[] = links.map(({ creditId, amount }) => {
    const credit = choices.get(creditId);
    return { creditId, cents: parseMinor(amount) ?? 0, available: credit?.availableMinor ?? 0,
      total: credit ? -credit.amountMinor : 0 };
  });
  const manual = received.trim() ? parseMinor(received) : 0;
  const allocated = claims.reduce((n, c) => n + c.cents, 0);
  const receivedMinor = manual === null ? null : manual + allocated;
  const changed = enabled && (!sameShares(base.allocations, claims) ||
    expectedMinor !== base.expectedMinor || receivedMinor !== (base.receivedMinor ?? 0));
  const valid = expectedMinor !== null && expectedMinor > 0 && expectedMinor <= base.originalMinor &&
    receivedMinor !== null && receivedMinor <= base.originalMinor &&
    claims.every(c => c.cents > 0 && c.cents <= c.available);
  const preview = changed && valid ? reimbursementBalance(base.originalMinor, expectedMinor, receivedMinor) : null;
  const owedMinor = changed ? preview?.owed ?? null : base.owedMinor;
  const netMinor = changed ? preview?.net ?? null : base.netMinor;

  function update(values: Fields) {
    setDraft(JSON.stringify(values) === JSON.stringify(savedFields(base)) ? undefined : { base, values });
    if (!feedback?.conflict) setFeedback(null);
  }

  async function save(expectedMinor: number | null, receivedMinor: number, deleted = false) {
    const receipt = await write({
      type: "transaction.reimbursement.set",
      payload: {
        previous: base.allocations,
        allocations: expectedMinor === null ? [] : claims,
        transactionId: base.transactionId, expectedRevision: base.revision,
        expectedBalance: reimbursementSnapshot(base, base.originalMinor),
        expectedLinkedBalance: linkedSnapshot(base),
        ...(deleted ? { deleted } : {}), expectedMinor, receivedMinor,
      },
    }, deleted ? "Reimbursement deleted from tracking." : expectedMinor === null ? "Reimbursement override cleared." : "Reimbursement saved.");
    if (!receipt) return;

    setConfirmed({
      previous: reimbursement,
      value: { credits: base.credits, ...transactionReimbursement(base.transactionId, base.originalMinor, base.linkedBalance ? [base.linkedBalance] : [], {
        row: 0, deleted, revision: receipt.id, expectedMinor, receivedMinor,
        allocations: expectedMinor === null ? [] : claims.map(({ creditId, cents }) => ({ creditId, cents })),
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
              <label>Expected back (USD)
                <input value={expected} required inputMode="decimal" maxLength={16}
                  onChange={(event) => update({ ...fields, expected: event.target.value })} />
              </label>
              <label>Other payments (USD)
                <input value={received} inputMode="decimal" maxLength={16} placeholder="0.00"
                  onChange={(event) => update({ ...fields, received: event.target.value })} />
              </label>
              <div className="col-span-full grid min-w-0 gap-3">
                {claims.map(({ creditId, cents, available, total }, i) => {
                  const credit = choices.get(creditId);
                  return <div key={creditId} className="grid min-w-0 gap-2 rounded-xl border border-[var(--border)] p-3 wrap-anywhere">
                    <strong>{credit?.merchant ?? "Unavailable receipt"} · {creditId.slice(-5)}</strong>
                    {credit && <small>{credit.card} · {credit.date} · {displayAmount(total)} received</small>}
                    <label>Allocate from receipt {i + 1} (USD)
                      <input inputMode="decimal" required maxLength={16} value={links[i].amount}
                        onChange={event => update({ ...fields, links: links.map(link => link.creditId === creditId
                          ? { ...link, amount: event.target.value } : link) })} />
                    </label>
                    <p className={styles.muted}>{!credit ? "Reload to check this receipt or unlink it."
                      : !cents ? "Enter a positive amount." : cents > available ?
                        "Over receipt limit by " + displayAmount(cents - available) :
                        displayAmount(available) + " available including this charge · " +
                        displayAmount(available - cents) + " left for other charges"}</p>
                    <button type="button" className={styles.textLink} aria-label={"Unlink receipt " + (i + 1)}
                      onClick={() => update({ ...fields, links: links.filter(l => l.creditId !== creditId) })}>Unlink</button>
                  </div>;
                })}
                <ReceiptPicker choices={(base.credits ?? []).filter(c => !selected.has(c.id))} onAdd={credit => {
                  const remaining = base.originalMinor - (receivedMinor ?? 0);
                  const owed = (expectedMinor ?? 0) - (receivedMinor ?? 0);
                  const amount = Math.max(0, Math.min(credit.availableMinor ?? 0, owed > 0 ? owed : remaining, remaining));
                  update({ ...fields, links: [...links, { creditId: credit.id, amount: amount ? toInput(amount) : "" }],
                    expected: expected || toInput(base.originalMinor) });
                }} />
                <p className={styles.muted}>Add as many receipts as needed. Other payments stay separate when you unlink a receipt.</p>
                {receivedMinor !== null && receivedMinor > base.originalMinor && <p role="alert">
                  Payments exceed this charge by {displayAmount(receivedMinor - base.originalMinor)}.
                </p>}
              </div>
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
          if (window.confirm("Delete reimbursement tracking for this purchase? Linked Venmo receipts will be kept as other receipts.")) void save(null, 0, true);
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
