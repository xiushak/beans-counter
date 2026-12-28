import { useState } from "react";
import { displayAmount } from "@/lib/format";
import { CategoryFields } from "@/components/category-selection";
import type { RuleCategory } from "@/lib/review/merchant-rules";
import type { SplitEdit } from "@/lib/transactions/splits";
import styles from "@/app/transactions/transactions.module.css";
import { TransactionSaveStatus } from "./save-status";
import { useTransactionWrite } from "./use-transaction-write";

const empty = { amount: "", category: "", subcategory: "", tag: "" };
function cents(input: string) {
  if (!/^-?\d{1,12}(?:\.\d{1,2})?$/.test(input)) return 0;
  const [whole, part = ""] = input.replace("-", "").split(".");
  return Number(whole + part.padEnd(2, "0")) * (input.startsWith("-") ? -1 : 1);
}

export function SplitForm({
  editor,
  amount,
  options,
  onSaved,
  onReload,
}: {
  editor: SplitEdit;
  amount: number;
  options: RuleCategory[];
  onSaved: () => void;
  onReload: () => void;
}) {
  const { busy, write, feedback, setFeedback } = useTransactionWrite();
  const [draft, setDraft] = useState<{ revision: string; rows: (typeof empty)[] }>();
  const rows =
    draft?.rows ?? editor.parts.map(({ cents, ...part }) => ({ ...part, amount: (cents / 100).toFixed(2) }));
  const parts = rows.map(({ amount, ...part }) => ({ ...part, cents: cents(amount) }));
  const difference = amount - parts.reduce((n, p) => n + p.cents, 0);
  const stale = feedback?.conflict || (draft && draft.revision !== editor.revision);
  const ready =
    parts.length >= 2 && !difference && parts.every((p) => p.category && Math.sign(p.cents) === Math.sign(amount));
  function change(next: (typeof empty)[]) {
    setDraft({ revision: draft?.revision ?? editor.revision, rows: next });
    setFeedback(null);
  }
  async function save(remove: boolean) {
    if (stale || (!remove && !ready)) return;
    if (
      await write(
        { type: "transaction.split.set", payload: { ...editor, parts: remove ? [] : parts } },
        remove ? "Split removed." : "Split saved.",
      )
    ) {
      setDraft(undefined);
      onSaved();
    }
  }
  return (
    <section className={styles.panel} aria-label="Category splits">
      <h2>Category splits</h2>
      <p className={styles.muted}>
        Allocate {displayAmount(amount)} before refunds and reimbursements. A saved split replaces the single
        category in spending totals.
      </p>
      <div className={styles.editor}>
        {rows.map((row, i) => {
          const update = (value: Partial<typeof empty>) =>
            change(rows.map((r, j) => (i === j ? { ...r, ...value } : r)));
          return (
            <fieldset key={i} disabled={busy || !!stale}>
              <legend>Allocation {i + 1}</legend>
              <CategoryFields categories={options} choice={row} onChange={update} required />
              <label>
                Signed USD
                <input
                  type="text"
                  inputMode={amount < 0 ? "text" : "decimal"}
                  value={row.amount}
                  onChange={(e) => update({ amount: e.target.value })}
                />
              </label>
              <label>
                Tag (optional)
                <input value={row.tag} maxLength={250} onChange={(e) => update({ tag: e.target.value })} />
              </label>
              <button
                type="button"
                className={styles.textLink}
                onClick={() => change(rows.filter((_, j) => j !== i))}
              >
                Remove allocation {i + 1}
              </button>
            </fieldset>
          );
        })}
        {rows.length > 0 && (
          <p role="status">
            {displayAmount(difference)} remaining · Use at least two {amount < 0 ? "negative" : "positive"}{" "}
            amounts.
          </p>
        )}
        <div className={styles.actions}>
          <button
            type="button"
            className="account-action"
            disabled={busy || !!stale || rows.length >= 200}
            onClick={() => change(rows.length ? [...rows, empty] : [empty, empty])}
          >
            {rows.length ? "Add allocation" : "Split by category"}
          </button>
          {rows.length > 0 && (
            <button
              type="button"
              className={styles.primary}
              disabled={!draft || busy || !!stale || !ready}
              onClick={() => save(false)}
            >
              Save split
            </button>
          )}
          {editor.parts.length > 0 && (
            <button
              type="button"
              className={styles.textLink}
              disabled={busy || !!stale}
              onClick={() => {
                if (window.confirm("Remove the saved split and use the original category?")) void save(true);
              }}
            >
              Remove split
            </button>
          )}
          {(draft || stale) && (
            <button
              className={styles.textLink}
              disabled={busy}
              type="button"
              onClick={() => {
                setDraft(undefined);
                setFeedback(null);
                if (stale) onReload();
              }}
            >
              {stale ? "Discard and reload" : "Cancel changes"}
            </button>
          )}
        </div>
        <TransactionSaveStatus feedback={feedback} />
      </div>
    </section>
  );
}
