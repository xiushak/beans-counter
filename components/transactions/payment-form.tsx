import { unsettledStatus } from "@/lib/transactions/coverage";
import { useState } from "react";
import { displayAmount } from "@/lib/format";
import type { PaymentEdit, PaymentEditor } from "@/lib/transactions/payment";
import { dollars, tipTotal } from "@/lib/transactions/tip";
import { useTransactionWrite } from "./use-transaction-write";
import { TransactionSaveStatus } from "./save-status";
import s from "./payments.module.css";

export function PaymentForm({
  editor,
  amount,
  status,
  dining,
  onSaved,
  onReload,
}: {
  editor: PaymentEditor;
  amount: number;
  status?: string;
  dining: boolean;
  onSaved: () => void;
  onReload: () => void;
}) {
  const { busy, write, feedback } = useTransactionWrite();
  const [total, setTotal] = useState((amount / 100).toFixed(2));
  const initial =
    editor.receipt != null && editor.tip != null
      ? editor.receipt - editor.tip
      : editor.original;
  const [base, setBase] = useState((initial / 100).toFixed(2));
  const [subtotal, setSubtotal] = useState(
    editor.subtotal ? (editor.subtotal / 100).toFixed(2) : "",
  );
  const [custom, setCustom] = useState("");
  const [unit, setUnit] = useState<"percent" | "cash">("percent");
  const bill = dollars(base);
  const basis = subtotal ? dollars(subtotal) : bill;
  const preview = tipTotal(bill, basis, custom, unit);
  function apply(value: number) {
    setTotal((value / 100).toFixed(2));
    setState("Estimated");
  }
  const savedStatus =
    status === "Receipt verified"
      ? status
      : /^(settled|posted|confirmed|posted charge)$/i.test(status ?? "")
        ? "Settled"
        : "Estimated";
  const [state, setState] = useState<PaymentEdit["status"]>(savedStatus);
  const cents = dollars(total);
  const settled = savedStatus === "Settled";
  const undo = unsettledStatus(amount, editor.receipt);
  const dirty = cents !== amount || state !== savedStatus;
  async function save(next: PaymentEdit["status"], value = cents) {
    if (
      await write(
        {
          type: "transaction.payment.set",
          payload: {
            id: editor.id,
            revision: editor.revision,
            cents: next === "Automatic" ? amount : value,
            status: next,
          },
        },
        "Payment saved.",
      )
    )
      onSaved();
  }
  return (
    <section className={s.card} aria-label="Payment">
      {editor.assumption && (
        <p>
          Assumed settled · The selector shows the underlying payment status.
          Saving replaces this assumption.
        </p>
      )}
      <div className={s.quick}>
        <strong>{displayAmount(amount)}</strong>
        <select
          className={s.badge}
          aria-label="Change payment status"
          disabled={busy || dirty}
          value={savedStatus}
          onChange={(e) =>
            save(e.target.value as PaymentEdit["status"], amount)
          }
        >
          <option>Estimated</option>
          <option>Receipt verified</option>
          <option>Settled</option>
        </select>
        <button
          type="button"
          disabled={busy || dirty}
          onClick={() => save(settled ? undo : "Settled", amount)}
        >
          {settled ? "Undo settlement" : "Mark as settled"}
        </button>
      </div>
      {dirty && (
        <p>
          Save or discard your edits below before changing the saved status.
        </p>
      )}
      <details className={s.adjust}>
        <summary>
          {dining ? "Adjust amount and tip" : "Adjust amount"}
          {editor.manual ? " (manual)" : ""}
        </summary>
        <p>
          Original alert {displayAmount(editor.original)}
          {editor.receipt != null && (
            <> · Receipt {displayAmount(editor.receipt)}</>
          )}
          {editor.tip != null && (
            <> · Includes {displayAmount(editor.tip)} tip</>
          )}
        </p>
        <fieldset disabled={busy} className={s.fields}>
          {dining && (
            <div className={s.tips}>
              <h3>Calculate a tip</h3>
              <p>
                Exclude any tip from the bill. Enter a subtotal to tip before
                tax.
              </p>
              <div className={s.pair}>
                <label>
                  Bill with tax ($)
                  <input
                    inputMode="decimal"
                    value={base}
                    onChange={(e) => setBase(e.target.value)}
                  />
                </label>
                <label>
                  Pre-tax subtotal ($)
                  <input
                    placeholder="Optional"
                    inputMode="decimal"
                    value={subtotal}
                    onChange={(e) => setSubtotal(e.target.value)}
                  />
                </label>
              </div>
              {subtotal && (!basis || basis > bill) && (
                <p role="alert">
                  Enter a positive subtotal no larger than the bill.
                </p>
              )}
              <div className={s.presets}>
                {[15, 18, 20].map((p) => {
                  const result = tipTotal(bill, basis, String(p), "percent");
                  return (
                    <button
                      type="button"
                      key={p}
                      disabled={!result}
                      onClick={() => apply(result)}
                    >
                      {p}%<small>{result ? displayAmount(result) : "—"}</small>
                    </button>
                  );
                })}
              </div>
              <div className={s.custom}>
                <input
                  aria-label="Custom tip"
                  placeholder="Custom"
                  inputMode="decimal"
                  value={custom}
                  onChange={(e) => setCustom(e.target.value)}
                />
                <select
                  aria-label="Tip unit"
                  value={unit}
                  onChange={(e) =>
                    setUnit(e.target.value === "percent" ? "percent" : "cash")
                  }
                >
                  <option value="percent">%</option>
                  <option value="cash">$</option>
                </select>
                <button
                  type="button"
                  disabled={!preview}
                  onClick={() => apply(preview)}
                >
                  Apply{preview ? " " + displayAmount(preview) : ""}
                </button>
              </div>
            </div>
          )}
          <div className={s.pair}>
            <label>
              Payment total ($)
              <input
                inputMode="decimal"
                value={total}
                onChange={(e) => {
                  setTotal(e.target.value);
                  setState("Estimated");
                }}
              />
            </label>
            <label>
              Status
              <select
                value={state}
                onChange={(e) =>
                  setState(e.target.value as PaymentEdit["status"])
                }
              >
                <option>Estimated</option>
                <option>Receipt verified</option>
                <option>Settled</option>
              </select>
            </label>
          </div>
          <p aria-live="polite">
            {cents
              ? displayAmount(cents - amount) +
                " change. Manual edits take priority over imports."
              : "Enter a positive total with up to two decimals."}
          </p>
          <div className={s.buttons}>
            <button
              type="button"
              disabled={!cents || cents >= 1e12}
              onClick={() => save(state)}
            >
              Save payment
            </button>
            {dirty && (
              <button
                type="button"
                onClick={() => {
                  setTotal((amount / 100).toFixed(2));
                  setState(savedStatus);
                }}
              >
                Discard edits
              </button>
            )}
            {editor.manual && (
              <button type="button" onClick={() => save("Automatic")}>
                Restore automatic
              </button>
            )}
            {feedback && (
              <button type="button" onClick={onReload}>
                Reload
              </button>
            )}
          </div>
        </fieldset>
      </details>
      <TransactionSaveStatus feedback={feedback} />
    </section>
  );
}
