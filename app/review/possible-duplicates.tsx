import Link from "next/link";
import { displayAmount, displayCard } from "@/lib/format";
import { getDuplicatePairsForOwner } from "@/lib/transactions/service";

export async function PossibleDuplicates() {
  const pairs = await getDuplicatePairsForOwner();
  return <details id="possible-duplicates" className="report-panel">
    <summary className="cursor-pointer font-semibold">Possible duplicates {pairs && `(${pairs.length})`}</summary>
    {!pairs ? <p role="status">Could not check for duplicates. Check workbook access and try again.</p> :
      <>
        <p className="report-panel__description">Matching merchants and amounts within three days on the same account or involving a manual entry. Repeated purchases are possible. Both entries remain until you decide.</p>
        {pairs.length === 0 && <p>No matching expenses found.</p>}
        <ul className="grid max-h-96 gap-3 overflow-y-auto">
          {pairs.map(pair => <li className="grid gap-1 border-t border-[var(--border)] py-2" key={pair[0].key}>
            <strong>{displayAmount(pair[0].amountMinor)}</strong>
            {pair.map(tx => <Link className="break-words underline" key={tx.key} prefetch={false} href={`/transactions/${tx.key}`}>
              {tx.date} · {tx.merchant} · {displayCard(tx.card, tx.cardEnding)} · {tx.type}
            </Link>)}
          </li>)}
        </ul>
      </>}
  </details>;
}
