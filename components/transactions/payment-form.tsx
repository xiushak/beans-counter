import { useState } from "react";
import { displayAmount } from "@/lib/format";
import type { PaymentEdit, PaymentEditor } from "@/lib/transactions/payment";
import { dollars, withTip } from "@/lib/transactions/tip";
import { useTransactionWrite } from "./use-transaction-write";
import { TransactionSaveStatus } from "./save-status";
import styles from "@/app/transactions/transactions.module.css";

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
  const [base, setBase] = useState((editor.original / 100).toFixed(2));
  const [state, setState] = useState<PaymentEdit["status"]>(
    status === "Settled" || status === "Receipt verified"
      ? status
      : "Estimated",
  );
  const cents = dollars(total);
  async function save(next: PaymentEdit["status"]) {
    if (
      await write(
        {
          type: "transaction.payment.set",
          payload: {
            id: editor.id,
            revision: editor.revision,
            cents: next === "Automatic" ? amount : cents,
            status: next,
          },
        },
        "Payment saved.",
      )
    )
      onSaved();
  }
  return (
    <details className={styles.panel}>
      <summary>
        Adjust payment · {displayAmount(amount)}{" "}
        {editor.manual ? "(manual)" : ""}
      </summary>
      {editor.receipt != null && (
        <p>Receipt total {displayAmount(editor.receipt)}</p>
      )}
      <fieldset disabled={busy}>
        {dining && (
          <>
            <p>
              Only add a tip if it isn’t included. Choose the pre-tip bill
              below. Each button uses the same base.
            </p>
            <label>
              Bill before tip ($){" "}
              <input
                inputMode="decimal"
                value={base}
                onChange={(e) => setBase(e.target.value)}
              />
            </label>
            <div>
              {[15, 18, 20].map((p) => {
                const result = withTip(dollars(base), p);
                return (
                  <button
                    className="account-action"
                    type="button"
                    key={p}
                    disabled={!result}
                    onClick={() => {
                      setTotal((result / 100).toFixed(2));
                      setState("Estimated");
                    }}
                  >
                    {p}% · {displayAmount(result)}
                  </button>
                );
              })}
            </div>
          </>
        )}
        <p>
          <label>
            Payment total ($){" "}
            <input
              inputMode="decimal"
              value={total}
              onChange={(e) => {
                setTotal(e.target.value);
                setState("Estimated");
              }}
            />
          </label>
        </p>
        <label>
          Status{" "}
          <select
            value={state}
            onChange={(e) => setState(e.target.value as PaymentEdit["status"])}
          >
            <option>Estimated</option>
            <option>Receipt verified</option>
            <option>Settled</option>
          </select>
        </label>
        <p>
          {cents
            ? displayAmount(cents - amount) + " change"
            : "Enter a positive total with up to two decimals."}{" "}
          Manual edits take priority over imports.
        </p>
        <button
          type="button"
          className="account-action"
          disabled={!cents || cents >= 1e12}
          onClick={() => save(state)}
        >
          Save payment
        </button>
        {editor.manual && (
          <button
            type="button"
            className="account-action"
            onClick={() => save("Automatic")}
          >
            Use automatic amount and status
          </button>
        )}
      </fieldset>
      <TransactionSaveStatus feedback={feedback} />
      {feedback && (
        <button type="button" className="account-action" onClick={onReload}>
          Reload payment
        </button>
      )}
    </details>
  );
}
