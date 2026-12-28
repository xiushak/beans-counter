"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { displayAmount } from "@/lib/format";
import type {
  MonthPreview,
  MonthEdit,
} from "@/lib/transactions/month-settlement";
import { useTransactionWrite } from "./use-transaction-write";
import { TransactionSaveStatus } from "./save-status";
import s from "./payments.module.css";

function monthLabel(month: string) {
  return new Date(month + "-01T00:00:00Z").toLocaleDateString("en-US", {
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
}
export function MonthSettlement({ preview }: { preview: MonthPreview }) {
  const { revision, months, batches } = preview;
  const { write, busy, feedback, setFeedback } = useTransactionWrite();
  const router = useRouter();
  const [picked, setPicked] = useState<string[]>([]);
  const [skipTips, setSkipTips] = useState(false);
  const [review, setReview] = useState<MonthEdit>();
  const [done, setDone] = useState(false);
  if (!months.length && !batches.length) return null;
  const available = months
    .map((m) => ({
      ...m,
      count: m.count - (skipTips ? m.tips.count : 0),
      cents: m.cents - (skipTips ? m.tips.cents : 0),
    }))
    .filter((m) => m.count);
  const selected = available.filter((m) => picked.includes(m.month));
  const undo =
    review && "undo" in review
      ? batches.find((b) => b.batch === review.undo)
      : undefined;
  const total =
    undo ??
    selected.reduce(
      (a, x) => ({ count: a.count + x.count, cents: a.cents + x.cents }),
      { count: 0, cents: 0 },
    );
  async function save() {
    if (!review || !total.count) return;
    const result = await write(
      { type: "transaction.months", payload: review },
      undo ? "Batch undone." : "Previous months marked as assumed settled.",
    );
    if (result) {
      setDone(true);
      router.refresh();
    }
  }
  return (
    <details className={s.batch}>
      <summary>Settle previous months</summary>
      <p>
        All pages, ignoring list filters. Current and future months are
        excluded. Amounts stay unchanged, and new receipts can still update
        automatic payments.
      </p>
      <fieldset className={s.fields} disabled={busy || done}>
        {review ? (
          <>
            <h3>
              {undo ? "Undo assumed settlement" : "Review assumed settlement"}
            </h3>
            <p>
              {(undo ? undo.months : selected.map((m) => m.month))
                .map(monthLabel)
                .join(" · ")}
            </p>
            <strong>
              {total.count} charges · {displayAmount(total.cents)}
            </strong>
            <p>
              {undo
                ? "Only unchanged assumptions in this batch will be removed."
                : "These payments will be marked assumed settled, without verifying them with a bank."}
            </p>
            <div className={s.buttons}>
              <button type="button" onClick={save}>
                {undo ? "Confirm undo" : "Confirm assumed settlement"}
              </button>
              <button
                type="button"
                onClick={() => {
                  setReview(undefined);
                  setFeedback(null);
                }}
              >
                Back
              </button>
            </div>
          </>
        ) : (
          <>
            {months.length > 0 && (
              <>
                <label className={s.tipFilter}>
                  <input
                    type="checkbox"
                    checked={skipTips}
                    onChange={(e) => setSkipTips(e.target.checked)}
                  />
                  Exclude likely tipped charges (dining, delivery, rides and
                  personal care)
                </label>
                <div className={s.shortcuts}>
                  <button
                    type="button"
                    disabled={!available.length}
                    onClick={() => setPicked(available.map((m) => m.month))}
                  >
                    Select all previous months
                  </button>
                  <button type="button" onClick={() => setPicked([])}>
                    Clear
                  </button>
                </div>
                <div className={s.scroll}>
                  {available.map((m) => (
                    <label className={s.row} key={m.month}>
                      <input
                        type="checkbox"
                        checked={picked.includes(m.month)}
                        onChange={(e) =>
                          setPicked(
                            e.target.checked
                              ? [...picked, m.month]
                              : picked.filter((v) => v !== m.month),
                          )
                        }
                      />
                      <span>
                        {monthLabel(m.month)} <small>{m.count} charges</small>
                      </span>
                      <b>{displayAmount(m.cents)}</b>
                    </label>
                  ))}
                  {!available.length && (
                    <p>No charges left after exclusions.</p>
                  )}
                </div>
                <div className={s.buttons}>
                  <button
                    type="button"
                    disabled={!selected.length}
                    onClick={() =>
                      setReview({
                        revision,
                        months: selected.map((m) => m.month),
                        skipTips,
                      })
                    }
                  >
                    Review {total.count} charges · {displayAmount(total.cents)}
                  </button>
                </div>
              </>
            )}
            {batches.length > 0 && (
              <>
                <h3>Previous batches</h3>
                {batches.map((b) => (
                  <div className={s.line} key={b.batch}>
                    <span>
                      {b.months.map(monthLabel).join(", ")} · {b.count} charges
                      · {displayAmount(b.cents)}
                    </span>
                    <button
                      type="button"
                      onClick={() => setReview({ revision, undo: b.batch })}
                    >
                      Undo batch
                    </button>
                  </div>
                ))}
              </>
            )}
          </>
        )}
      </fieldset>
      <TransactionSaveStatus feedback={feedback} />
    </details>
  );
}
