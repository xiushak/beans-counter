"use client";
import { settlementPageSize } from "@/lib/transactions/coverage";
import { MonthSettlement } from "./month-settlement";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { TransactionTimestamp } from "@/components/transactions/transaction-metadata";
import { displayAmount, displayCard } from "@/lib/format";
import type { TransactionList } from "@/lib/transactions/types";
import { useTransactionWrite } from "./use-transaction-write";
import { TransactionSaveStatus } from "./save-status";
import s from "./payments.module.css";

const groups = ["estimated", "receipt", "assumed", "settled"] as const;
const labels = {
  estimated: "Estimated",
  receipt: "Receipt verified",
  assumed: "Assumed settled",
  settled: "Settled",
};
export function PaymentCoverage({
  previous,
  coverage,
  candidates = [],
}: Pick<TransactionList, "previous" | "coverage" | "candidates">) {
  const router = useRouter();
  const [picked, setPicked] = useState<string[]>([]);
  const [confirm, setConfirm] = useState(false);
  const { busy, write, feedback, setFeedback } = useTransactionWrite();
  if (!coverage) return null;
  const { totals, counts } = coverage;
  const all =
    totals.estimated + totals.assumed + totals.receipt + totals.settled;
  if (!all)
    return previous ? (
      <section className={s.card}>
        <MonthSettlement key={previous.revision} preview={previous} />
      </section>
    ) : null;
  const selected = candidates.filter((c) => picked.includes(c.revision));
  const verified = candidates.filter((x) => x.status === "Receipt verified");
  function pick(rows: typeof candidates) {
    setFeedback(null);
    setPicked(rows.map((x) => x.revision));
  }
  const sum = selected.reduce((n, x) => n + x.amountMinor, 0);
  async function settle() {
    if (!confirm || !selected.length) return;
    const result = await write(
      {
        type: "transaction.settle",
        payload: {
          items: selected.map(({ id, revision }) => ({ id, revision })),
        },
      },
      selected.length + " payments settled.",
    );
    setConfirm(false);
    if (result) {
      setPicked([]);
      router.refresh();
    }
  }
  return (
    <section className={s.card} aria-label="Payment coverage">
      <div className={s.line}>
        <h2>Payment coverage</h2>
        <span>{displayAmount(all)} in filtered card charges</span>
      </div>
      <div className={s.bar} aria-hidden>
        {groups
          .filter((g) => g !== "assumed" || counts.assumed > 0)
          .map((g) => (
            <i
              key={g}
              className={s[g]}
              style={{ width: (totals[g] / all) * 100 + "%" }}
            />
          ))}
      </div>
      <div className={s.stats}>
        {groups
          .filter((g) => g !== "assumed" || counts.assumed > 0)
          .map((g) => (
            <div key={g}>
              <span>
                <i className={s[g]} />
                {labels[g]} · {counts[g]}
              </span>
              <strong>{displayAmount(totals[g])}</strong>
            </div>
          ))}
      </div>
      {previous && (
        <MonthSettlement key={previous.revision} preview={previous} />
      )}
      {candidates.length > 0 && (
        <details className={s.batch}>
          <summary>Settle payments on this page</summary>
          <p>
            {confirm
              ? "Confirm only charges you’ve checked. This keeps their current amounts."
              : `Choose up to ${settlementPageSize} charges at a time.`}
          </p>
          {!confirm && (
            <div className={s.shortcuts}>
              <button
                type="button"
                disabled={busy || candidates.length > settlementPageSize || selected.length === candidates.length}
                onClick={() => pick(candidates)}
              >
                Select all on page ({candidates.length})
              </button>
              {verified.length > 0 && verified.length < candidates.length && (
                <button
                  type="button"
                  disabled={busy || verified.length > settlementPageSize}
                  onClick={() => pick(verified)}
                >
                  Receipt verified only ({verified.length})
                </button>
              )}
            </div>
          )}
          <div className={s.scroll}>
            {(confirm ? selected : candidates).map((x) => (
              <label key={x.id} className={s.row}>
                <input
                  type="checkbox"
                  disabled={busy || confirm || (selected.length >= settlementPageSize && !picked.includes(x.revision))}
                  checked={picked.includes(x.revision)}
                  onChange={(e) => {
                    setFeedback(null);
                    setPicked(
                      e.target.checked
                        ? [...picked, x.revision]
                        : picked.filter((k) => k !== x.revision),
                    );
                  }}
                />
                <div>
                  {x.merchant}
                  <small>
                    <TransactionTimestamp date={x.date} /> · {displayCard(x.card, x.cardEnding)} ·{" "}
                    {x.status === "Receipt verified"
                      ? "Receipt verified"
                      : "Estimated"}
                  </small>
                </div>
                <b>{displayAmount(x.amountMinor)}</b>
              </label>
            ))}
          </div>
          <div className={s.buttons}>
            <button
              disabled={busy || !selected.length}
              onClick={() => (confirm ? settle() : setConfirm(true))}
            >
              {confirm ? "Confirm settlement" : "Review selected"} (
              {selected.length}) · {displayAmount(sum)}
            </button>
            <button
              disabled={busy}
              onClick={() => (confirm ? setConfirm(false) : pick([]))}
            >
              {confirm ? "Back" : "Clear"}
            </button>
          </div>
        </details>
      )}
      <TransactionSaveStatus feedback={feedback} />
    </section>
  );
}
