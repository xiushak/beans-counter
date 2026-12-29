import Link from "next/link";
import { TransactionTimestamp } from "@/components/transactions/transaction-metadata";
import { displayAmount } from "@/lib/format";
import type { RefundLink } from "@/lib/transactions/refund-links";

export function RefundLinks({ links }: { links?: RefundLink[] }) {
  if (!links?.length) return null;
  return (
    <ul aria-label="Refund matching" className="grid gap-2 break-words text-sm">
      {links.map(link => {
        if (link.confidence === "Unmatched") return <li key="unmatched">No original purchase matched yet.</li>;
        const { key, merchant, date, amountMinor } = link.transaction;
        return <li key={key}>
          <strong>{link.relation}</strong> · {link.confidence}<br />
          <Link className="underline" href={`/transactions/${key}`} prefetch={false} target="_blank" rel="noopener noreferrer">
            {merchant} · <TransactionTimestamp date={date} /> · {displayAmount(amountMinor)}
            <span className="sr-only"> (opens in a new tab)</span>
          </Link>
        </li>;
      })}
    </ul>
  );
}
