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
type Fields = { creditId: string; enabled: boolean; expected: string; received: string };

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
  return { creditId: base.creditId ?? "", enabled: (base.expectedMinor ?? 0) > 0, expected: toInput(base.expectedMinor), received: toInput(base.receivedMinor) };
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
  const [search, setSearch] = useState("");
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
  const receivedMinor = received.trim() ? parseMinor(received) : 0;
  const changed = enabled && (creditId !== (base.creditId ?? "") || expectedMinor !== base.expectedMinor || receivedMinor !== (base.receivedMinor ?? 0));
  const valid = expectedMinor !== null && expectedMinor > 0 && expectedMinor <= base.originalMinor &&
    receivedMinor !== null && receivedMinor <= base.originalMinor;
  const preview = changed && valid ? reimbursementBalance(base.originalMinor, expectedMinor, receivedMinor) : null;
  const owedMinor = changed ? preview?.owed ?? null : base.owedMinor;
  const netMinor = changed ? preview?.net ?? null : base.netMinor;

  function update(values: Fields) {
    setDraft(updateTransactionDraft(draft, saved, values, savedFields));
  }

  async function save(expectedMinor: number | null, receivedMinor: number) {
    const receipt = await write({
      type: "transaction.reimbursement.set",
      payload: {
        transactionId: base.transactionId, expectedRevision: base.revision,
        expectedBalance: reimbursementSnapshot(base, base.originalMinor),
        expectedLinkedBalance: linkedSnapshot(base),
        expectedMinor, receivedMinor, creditId: expectedMinor === null ? null : creditId || null,
      },
    }, expectedMinor === null ? "Reimbursement override cleared." : "Reimbursement saved.");
    if (!receipt) return;

    setConfirmed({
      previous: reimbursement,
      value: { credits: base.credits, ...transactionReimbursement(base.transactionId, base.originalMinor, base.linkedBalance ? [base.linkedBalance] : [], {
        row: 0, revision: receipt.id, expectedMinor, receivedMinor, creditId: expectedMinor === null ? undefined : creditId || undefined,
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
                <label>Find a reimbursement credit
                  <input type="search" placeholder="Merchant, date, card or amount" value={search}
                    onChange={event => setSearch(event.target.value)} />
                </label>
                <label>Reimbursement transaction
                  <select className="min-w-0 w-full" value={creditId} onChange={event => {
                    const credit = base.credits?.find(item => item.id === event.target.value);
                    const amount = credit ? toInput(-credit.amountMinor) : "";
                    update({ ...fields, creditId: credit?.id ?? "", expected: expected || amount, received: amount });
                  }}>
                    <option value="">No link · enter received manually</option>
                    {creditId && !base.credits?.some(item => item.id === creditId) &&
                      <option disabled value={creditId}>Credit unavailable · unlink or replace</option>}
                    {base.credits?.filter(item => item.id === creditId ||
                      [item.date, item.card, item.merchant, displayAmount(-item.amountMinor)].join(" ")
                        .toLowerCase().includes(search.trim().toLowerCase())).map(item =>
                      <option key={item.id} value={item.id}>
                        {item.date} · {item.merchant} · {displayAmount(-item.amountMinor)} · {item.card} · {item.id.slice(-5)}
                      </option>)}
                  </select>
                </label>
                <p className={styles.muted}>{base.credits?.length
                  ? "Linking replaces Received with the full credit. Removing the link resets Received to zero."
                  : "No unused credits within the charge amount are available."}</p>
              </div>
              <label>Expected back (USD)
                <input value={expected} required inputMode="decimal" maxLength={16}
                  onChange={(event) => update({ ...fields, expected: event.target.value })} />
              </label>
              <label>Received (USD)
                <input readOnly={!!creditId} value={received} inputMode="decimal" maxLength={16} placeholder="0.00"
                  onChange={(event) => update({ ...fields, received: event.target.value })} />
              </label>
              {(owedMinor !== null || netMinor !== null) && <div className={`${styles.muted} col-span-full`}>
                {owedMinor !== null && `Still owed ${displayAmount(owedMinor)}`}
                {owedMinor !== null && netMinor !== null && " · "}
                {netMinor !== null && `Net paid ${displayAmount(netMinor)}`}
              </div>}
            </>
          )}
          <button className={styles.primary} type="submit" disabled={!changed || Boolean(conflict)}>
            {busy ? "Saving…" : "Save reimbursement"}
          </button>
        </fieldset>
      </form>}
      {saved.canClear && <div className={styles.editor}>
        {base.linkedBalance && <p className={styles.muted}>Clearing the override restores the linked workbook balance.</p>}
        <button className={styles.textLink} type="button" disabled={busy || Boolean(conflict)} onClick={() => { void save(null, 0); }}>
          Clear reimbursement override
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
