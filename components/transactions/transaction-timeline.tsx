import Link from "next/link";
import { displayAmount, displayDay } from "@/lib/format";
import { transactionEvents } from "@/lib/transactions/timeline";
import type { TransactionDetail } from "@/lib/transactions/types";
import styles from "@/app/transactions/transactions.module.css";

const clock = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", hour: "numeric", minute: "2-digit" });

export function TransactionTimeline({ transaction }: { transaction: TransactionDetail }) {
  const events = transactionEvents(transaction);
  return <details className={styles.panel}>
    <summary className="cursor-pointer font-semibold">Transaction timeline ({events.length})</summary>
    <ol className="mt-4 grid gap-3 border-l border-[var(--border)] pl-4">
      {events.map(({ at, day, title, key, amount }, index) => <li key={index} className="grid gap-0.5">
        <time className={styles.muted} dateTime={at ?? day}>
          {displayDay(day)}{at && " · " + clock.format(new Date(at)) + " ET"}
        </time>
        <div className="flex flex-wrap justify-between gap-x-3">
          {key ? <Link className="underline" prefetch={false} href={"/transactions/" + encodeURIComponent(key)}>{title}</Link>
            : <span>{title}</span>}
          {amount !== undefined && <strong>{displayAmount(amount)}</strong>}
        </div>
      </li>)}
    </ol>
    {transaction.payment?.receipt !== undefined && <p className="mt-3">
      Final receipt · {displayAmount(transaction.payment.receipt)} (receipt time unavailable)
    </p>}
    <p className={styles.muted}>{transaction.auditEvents === undefined
      ? "App edit history unavailable. Showing transaction evidence only."
      : "Includes linked activity and identifiable app edits. Changes made directly in Sheets may be missing."}</p>
  </details>;
}
