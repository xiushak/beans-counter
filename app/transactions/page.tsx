import { cookies } from "next/headers";
import { pageSize } from "@/lib/preferences/display";
import { ManualExpense } from "@/components/transactions/manual-expense";
import { PaymentCoverage } from "@/components/transactions/payment-coverage";
import { BeansproutLoading } from "@/lib/delights/beansprout-loading";
import { Choices } from "@/components/filter-choices";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { RestoreDeletedTransaction } from "@/components/transactions/restore-deleted-transaction";
import { TransactionDialogProvider } from "@/components/transactions/transaction-dialog";
import { TransactionResultLink, TransactionResults } from "./transaction-results";
import { WorkspaceNav } from "@/components/workspace-nav";
import { getTransactionsForOwner } from "@/lib/transactions/service";
import type { TransactionFilters } from "@/lib/transactions/types";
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
  const result = await getTransactionsForOwner(params, pageSize((await cookies()).get("beans-size")?.value));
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
          {!deleted && result.list.source === "sheets" && <ManualExpense categories={result.list.manualCategories ?? []} />}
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
            {result.list.total ? !deleted ? (
              <TransactionResults live={result.list.source === "sheets"} key={JSON.stringify(result.filters)} items={result.list.items} />
            ) : <ul className={styles.results}>
              {result.list.deletedItems?.map((transaction) => <li key={transaction.transactionId} className={styles.resultRow}>
                {transaction.summary ? <TransactionResultLink transaction={transaction.summary} /> :
                  <div className={`${styles.resultMain} px-1 py-3`}>
                    <strong>Transaction details unavailable</strong>
                    <span className={styles.muted}>{transaction.transactionId}</span>
                  </div>}
                {transaction.transactionId.startsWith("manual-")
                  ? <Link href={`/transactions/${transaction.summary?.key}`} className={styles.textLink}>Review and restore</Link>
                  : <RestoreDeletedTransaction key={transaction.revision} {...transaction} />}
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
