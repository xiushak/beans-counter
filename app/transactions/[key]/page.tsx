import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { WorkspaceNav } from "@/components/workspace-nav";
import { getTransactionForOwner } from "@/lib/transactions/service";
import { displayAmount, displayDay } from "../format";
import styles from "../transactions.module.css";
import { TransactionEditor } from "./transaction-editor";

export default function TransactionPage({ params }: { params: Promise<{ key: string }> }) {
  return (
    <Suspense fallback={<main className={styles.page}><p role="status">Loading transaction…</p></main>}>
      <OwnerTransaction params={params} />
    </Suspense>
  );
}

async function OwnerTransaction({ params }: { params: Promise<{ key: string }> }) {
  const { key } = await params;
  const result = await getTransactionForOwner(key);
  if (result.kind === "signed-out") redirect("/sign-in");

  return (
    <>
      <WorkspaceNav />
      <main className={styles.page}>
        <Link className={styles.textLink} href="/transactions" prefetch={false}>All transactions</Link>
        {result.kind !== "detail" ? <section className={styles.panel}>
          <h1>{result.kind === "unavailable" ? "Transaction unavailable" : "Transaction not found"}</h1>
          <p className={styles.muted}>{result.kind === "unavailable" ? "Try again shortly." : "It may have changed. Reopen it from the transaction list."}</p>
        </section> : <>
          {result.source === "fixture" && <p className={styles.notice}>Sample transaction</p>}
          <div className={styles.detailHeading}>
            <h1>{result.transaction.merchant}</h1>
            <p>{displayAmount(result.transaction.amountMinor)}</p>
          </div>
          <section className={styles.panel} aria-label="Transaction details">
            <dl className={styles.details}>
              <div><dt>Date</dt><dd><time dateTime={result.transaction.date}>{displayDay(result.transaction.date)}</time></dd></div>
              {result.transaction.timeEt && <div><dt>Time (ET)</dt><dd>{result.transaction.timeEt}</dd></div>}
              <div><dt>Card</dt><dd>{result.transaction.card}{result.transaction.cardEnding && ` ending in ${result.transaction.cardEnding}`}</dd></div>
              <div><dt>Type</dt><dd>{result.transaction.type}</dd></div>
              <div><dt>Status</dt><dd>{result.transaction.status ?? "Unspecified"}</dd></div>
              <div><dt>Category</dt><dd>{result.transaction.category ?? "Uncategorized"}</dd></div>
              {result.transaction.subcategory && <div><dt>Subcategory</dt><dd>{result.transaction.subcategory}</dd></div>}
              {result.transaction.tags && <div><dt>Tags</dt><dd>{result.transaction.tags}</dd></div>}
              {result.transaction.memo && <div className={styles.wide}><dt>Memo</dt><dd className={styles.memo}>{result.transaction.memo}</dd></div>}
            </dl>
            {result.transaction.sources.length > 0 && <ul className={styles.sources} aria-label="Source evidence">
              {result.transaction.sources.map((source) => <li key={source.href}>
                <a className={styles.textLink} href={source.href} target="_blank" rel="noreferrer">{source.label}</a>
              </li>)}
            </ul>}
          </section>
          {result.transaction.editor ? <TransactionEditor editor={result.transaction.editor} /> :
            <p className={styles.muted}>{result.source === "fixture" ? "Sample transactions are read-only." : "Editing is unavailable for this transaction."}</p>}
        </>}
      </main>
    </>
  );
}
