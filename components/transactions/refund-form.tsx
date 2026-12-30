import { useState } from "react";
import { displayAmount } from "@/lib/format";
import type { RefundEditor } from "@/lib/transactions/refund-edit";
import styles from "@/app/transactions/transactions.module.css";
import { TransactionSaveStatus } from "./save-status";
import { useTransactionWrite } from "./use-transaction-write";

export function RefundForm({
  editor,
  onSaved,
  onReload,
}: {
  editor: RefundEditor;
  onSaved: () => void;
  onReload: () => void;
}) {
  const { write, busy, feedback, setFeedback } = useTransactionWrite();
  const [draft, setDraft] = useState<{ revision: string; refund: string; purchase: string }>();
  const { id, revision, refunds, purchases } = editor;
  const self = refunds.find((r) => r.id === id);
  const selected =
    self ?? refunds.find((r) => r.id === (draft?.refund ?? refunds.find((x) => x.original === id)?.id));
  const purchase = draft?.purchase ?? selected?.original ?? "";
  const stale = !!draft && draft.revision !== revision;
  const label = (r: RefundEditor["purchases"][number]) =>
    [r.date, r.merchant, displayAmount(r.cents), r.category, r.id.slice(-5)].filter(Boolean).join(" · ");
  const canMatch = (p: RefundEditor["purchases"][number], r: RefundEditor["refunds"][number]) =>
    p.date <= r.date && p.cents >= -r.cents &&
    ![p, r].some(item => /failed|cancel+ed|reversed|declined/i.test(item.status ?? ""));
  const focus = purchases.find(p => p.id === id);
  const validTarget = selected && purchases.some(p => p.id === purchase && canMatch(p, selected));
  async function save(target: string) {
    if (!selected || stale) return;
    if (
      await write(
        { type: "transaction.refund.set", payload: { id, refund: selected.id, purchase: target, revision } },
        target ? "Refund match saved." : "Refund unlinked.",
      )
    ) {
      setDraft(undefined);
      onSaved();
    }
  }
  return (
    <details className={styles.editor}>
      <summary>Match a refund</summary>
      <p className={styles.muted}>
        Match a full or partial credit on this account. Source status and categories stay unchanged.
      </p>
      <fieldset disabled={busy || stale || feedback?.conflict}>
        {!self && (
          <label className={styles.wide}>
            Refund
            <select
              className="min-w-0 w-full"
              value={selected?.id ?? ""}
              onChange={(e) => {
                const refund = e.target.value;
                setDraft({ revision, refund, purchase: id });
              }}
            >
              <option value="">Choose a credit</option>
              {refunds.filter(r => r.original === id || (focus && canMatch(focus, r))).map((r) => (
                <option key={r.id} value={r.id}>
                  {label(r)}
                  {r.original === id ? " · Linked here" : r.original ? " · Linked elsewhere" : ""}
                </option>
              ))}
            </select>
          </label>
        )}
        {selected && (
          <>
            <label className={styles.wide}>
              Original purchase
              <select
                className="min-w-0 w-full"
                value={purchase}
                onChange={(e) => setDraft({ revision, refund: selected.id, purchase: e.target.value })}
              >
                <option value="">Choose a charge</option>
                {purchases
                  .filter(
                    (p) => (canMatch(p, selected) && (self || selected.original === id || p.id === id)) || p.id === selected.original,
                  )
                  .map((p) => (
                    <option key={p.id} value={p.id}>
                      {label(p)}
                    </option>
                  ))}
              </select>
            </label>
            <button className={styles.primary} type="button" disabled={!validTarget || (!self && selected.original !== id && purchase !== id)} onClick={() => save(purchase)}>
              {selected.original && selected.original !== purchase ? "Move refund" : "Confirm match"}
            </button>
            {selected.original && (self || selected.original === id) && (
              <button type="button" className={styles.textLink} onClick={() => save("")}>
                Unlink refund
              </button>
            )}
          </>
        )}
      </fieldset>
      <TransactionSaveStatus feedback={feedback} />
      {(stale || feedback?.conflict) && (
        <button
          type="button"
          className="account-action"
          onClick={() => {
            setDraft(undefined);
            setFeedback(null);
            onReload();
          }}
        >
          Reload refund details
        </button>
      )}
    </details>
  );
}
