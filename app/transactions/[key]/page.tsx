import { BeansproutLoading } from "@/lib/delights/beansprout-loading";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { TransactionWorkspace } from "@/components/transactions/transaction-workspace";
import { WorkspaceNav } from "@/components/workspace-nav";
import { getTransactionForOwner } from "@/lib/transactions/service";
import { displayAmount } from "@/lib/format";
import styles from "../transactions.module.css";

export default function TransactionPage({ params }: { params: Promise<{ key: string }> }) {
  return (
    <Suspense fallback={<main className={styles.page}><BeansproutLoading label="Loading transaction…" /></main>}>
      <OwnerTransaction params={params} />
    </Suspense>
  );
}

async function OwnerTransaction({ params }: { params: Promise<{ key: string }> }) {
  const { key } = await params;
  const result = await getTransactionForOwner(key);
  if (result.kind === "signed-out") redirect("/sign-in");
  if (result.kind === "detail" && result.transaction.key !== key) {
    redirect(`/transactions/${encodeURIComponent(result.transaction.key)}`);
  }

  return (
    <>
      <WorkspaceNav current="/transactions" />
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
          <TransactionWorkspace transaction={result.transaction} />
        </>}
      </main>
    </>
  );
}
