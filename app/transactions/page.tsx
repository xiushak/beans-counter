import { PaymentCoverage } from "@/components/transactions/payment-coverage";
import { BeansproutLoading } from "@/lib/delights/beansprout-loading";
import { Choices } from "@/components/filter-choices";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { RestoreDeletedTransaction } from "@/components/transactions/restore-deleted-transaction";
import { TransactionDialogProvider, TransactionOptions } from "@/components/transactions/transaction-dialog";
import { TransactionCategory, TransactionTimestamp } from "@/components/transactions/transaction-metadata";
import { WorkspaceNav } from "@/components/workspace-nav";
import { getTransactionsForOwner } from "@/lib/transactions/service";
import type { TransactionFilters, TransactionSummary } from "@/lib/transactions/types";
import { displayAmount, displayCard } from "@/lib/format";
import styles from "./transactions.module.css";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

function listHref(filters: TransactionFilters, page: number) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(filters)) {
    if (Array.isArray(value)) value.forEach(entry => params.append(key, entry));
    else if (key !== "page" && value) params.set(key, String(value));
  }
  if (page > 1) params.set("page", String(page));
  return params.size ? `/transactions?${params}` : "/transactions";
}

function options(values: string[], selected: string[]) {
  return [...new Set([...values, ...selected])];
}

function TransactionResultLink({ transaction }: { transaction: TransactionSummary }) {
  return <Link className={styles.resultLink} href={`/transactions/${transaction.key}`} prefetch={false}>
    <div className={styles.resultMain}>
      <strong>{transaction.merchant}</strong>
      <span>{displayCard(transaction.card, transaction.cardEnding)}</span>
    </div>
    <div className={styles.resultSecondary}>
      <TransactionCategory category={transaction.category} subcategory={transaction.subcategory} />
      <TransactionTimestamp date={transaction.date} timeEt={transaction.timeEt} />
    </div>
    <div className={styles.resultAmount}>
      <strong>{displayAmount(transaction.amountMinor)}</strong>
      <span>{transaction.status ?? transaction.type}</span>
    </div>
  </Link>;
}

export default function TransactionsPage({ searchParams }: { searchParams: SearchParams }) {
  return (
    <Suspense fallback={<main className={styles.page}><BeansproutLoading label="Loading transactions…" animation="curled" /></main>}>
      <OwnerTransactions searchParams={searchParams} />
    </Suspense>
  );
}

async function OwnerTransactions({ searchParams }: { searchParams: SearchParams }) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(await searchParams)) {
    if (Array.isArray(value)) value.forEach((entry) => params.append(key, entry));
    else if (value !== undefined) params.append(key, value);
  }
  const result = await getTransactionsForOwner(params);
  if (result.kind === "signed-out") redirect("/sign-in");

  const deleted = params.get("deleted") === "1";
  const clearHref = deleted ? "/transactions?deleted=1" : "/transactions";
  const otherView = result.kind === "list"
    ? listHref({ ...result.filters, deleted: deleted ? undefined : "1" }, 1)
    : deleted ? "/transactions" : "/transactions?deleted=1";

  return (
    <TransactionDialogProvider>
      <WorkspaceNav current="/transactions" />
      <main className={styles.page}>
        <header className={styles.detailHeading}>
          <h1>{deleted ? "Deleted transactions" : "Transactions"}</h1>
          {!deleted && <Link className={styles.textLink} href="/transactions/statement" prefetch={false}>Compare statement</Link>}
          {(result.kind === "unavailable" || (result.kind === "list" && result.list.source === "sheets")) && (
            <Link className={styles.textLink} href={otherView} prefetch={false}>
              {deleted ? "Active transactions" : "Deleted transactions"}
            </Link>
          )}
        </header>
        {result.kind === "invalid" && <div className={styles.panel} role="alert">
          <p>The filters are invalid. Check the dates or start a new search.</p>
          <Link className={styles.textLink} href="/transactions">Clear filters</Link>
        </div>}
        {result.kind === "unavailable" && <div className={styles.panel} role="alert">
          <p>Transactions are unavailable. <Link className={styles.textLink} href="/" prefetch={false}>Check your Google Sheets connection</Link>.</p>
        </div>}
        {result.kind === "list" && <>
          {result.list.source === "fixture" && <p className={styles.notice}>Sample transactions</p>}
          <form className={`${styles.panel} ${styles.filters}`} action="/transactions" method="get" aria-label="Filter transactions">
            <label className={styles.searchField}>Search
              <input type="search" name="q" maxLength={150} defaultValue={result.filters.q}
                placeholder={deleted ? "Merchant or transaction ID" : "Merchant, memo, or tag"} />
            </label>
            {result.filters.month && <input type="hidden" name="month" value={result.filters.month} />}
            {deleted && <input type="hidden" name="deleted" value="1" />}
            <label>From <input type="date" name="from" defaultValue={result.filters.from} /></label>
            <label>To <input type="date" name="to" defaultValue={result.filters.to} /></label>
            <div className={styles.wide}>
              <Choices
                key={JSON.stringify(result.filters)}
                cards={result.filters.card}
                categories={result.filters.category}
                legacyChildren={result.filters.subcategory}
                childKeys={result.filters.child}
                cardOptions={options(result.list.cards, result.filters.card)}
                groups={result.list.groups}
              />
            </div>
            <div className={styles.actions}>
              <button className={styles.primary} type="submit">Apply filters</button>
              <Link className={styles.textLink} href={clearHref}>Clear filters</Link>
            </div>
          </form>
          {!deleted && <PaymentCoverage key={JSON.stringify([result.filters,result.list.candidates?.map(x=>x.revision)])} previous={result.list.previous} coverage={result.list.coverage} candidates={result.list.candidates} />}
          <section aria-label="Transaction results" className={styles.panel}>
            <div className={styles.resultHeader}>
              <h2>{result.list.total} {result.list.total === 1 ? "result" : "results"}</h2>
              {result.filters.month && <p className={styles.muted}>Month: {result.filters.month}</p>}
            </div>
            {result.list.total ? <ul className={styles.results}>
              {result.list.deletedItems?.map((transaction) => <li key={transaction.transactionId} className={styles.resultRow}>
                {transaction.summary ? <TransactionResultLink transaction={transaction.summary} /> :
                  <div className={`${styles.resultMain} px-1 py-3`}>
                    <strong>Transaction details unavailable</strong>
                    <span className={styles.muted}>{transaction.transactionId}</span>
                  </div>}
                <RestoreDeletedTransaction key={transaction.revision} {...transaction} />
              </li>)}
              {!deleted && result.list.items.map((transaction) => <li key={transaction.key} className={styles.resultRow}>
                <TransactionResultLink transaction={transaction} />
                <TransactionOptions transactionKey={transaction.key} merchant={transaction.merchant} />
              </li>)}
            </ul> : <p className={styles.muted}>No transactions match these filters.</p>}
            {result.list.pageCount > 1 && <nav aria-label="Transaction pages" className={styles.pagination}>
              {result.list.page > 1 && <Link className={styles.textLink} href={listHref(result.filters, result.list.page - 1)} prefetch={false}>Previous</Link>}
              <span>Page {result.list.page} of {result.list.pageCount}</span>
              {result.list.page < result.list.pageCount && <Link className={styles.textLink} href={listHref(result.filters, result.list.page + 1)} prefetch={false}>Next</Link>}
            </nav>}
          </section>
        </>}
      </main>
    </TransactionDialogProvider>
  );
}
