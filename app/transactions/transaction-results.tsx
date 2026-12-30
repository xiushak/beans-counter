"use client";

import { BulkEditor } from "@/components/bulk-editor";

import Link from "next/link";
import { useState } from "react";
import { useDisplayPreferences } from "@/components/display-preferences";
import { TransactionCategory, TransactionTimestamp } from "@/components/transactions/transaction-metadata";
import { TransactionOptions } from "@/components/transactions/transaction-dialog";
import { HiddenRowsToggle } from "@/components/transactions/visibility";
import { displayAmount, displayCard } from "@/lib/format";
import type { TransactionSummary } from "@/lib/transactions/types";
import styles from "./transactions.module.css";

export function TransactionResultLink({ transaction, hidden }: { transaction: TransactionSummary; hidden?: boolean }) {
  const { compact } = useDisplayPreferences();
  return <Link data-compact={compact} className={styles.resultLink} href={`/transactions/${transaction.key}`} prefetch={false}>
    <div className={styles.resultMain}>
      <strong>{transaction.merchant}{hidden && " · Hidden"}</strong>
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

export function TransactionResults({ items, live }: { items: TransactionSummary[]; live: boolean }) {
  const { hiddenTransactions } = useDisplayPreferences();
  const [show, setShow] = useState(false);
  const hidden = new Set(hiddenTransactions);
  const count = items.filter(item => hidden.has(item.key)).length;
  return <>
    <HiddenRowsToggle count={count} show={show} onChange={setShow} />
    {live && <BulkEditor transactions={items.filter(item => show || !hidden.has(item.key))} />}
    <ul className={styles.results}>
      {items.map(transaction => {
        const concealed = hidden.has(transaction.key);
        if (concealed && !show) return null;
        return <li key={transaction.key} className={styles.resultRow}>
          <TransactionResultLink transaction={transaction} hidden={concealed} />
          <TransactionOptions transactionKey={transaction.key} merchant={transaction.merchant} />
        </li>;
      })}
    </ul>
  </>;
}
