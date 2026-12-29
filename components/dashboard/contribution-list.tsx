"use client";

import { useState } from "react";
import { useDisplayPreferences } from "@/components/display-preferences";
import { HiddenRowsToggle } from "@/components/transactions/visibility";
import { TransactionOptions } from "@/components/transactions/transaction-dialog";
import { TransactionCategory, TransactionTimestamp } from "@/components/transactions/transaction-metadata";
import { displayAmount } from "@/lib/format";
import type { ReportContribution } from "@/lib/reports/types";
import styles from "./contribution-list.module.css";

export function ContributionList({ title, rows, amountMinor, initialOpen = false, net = false }: {
  title: string;
  rows: ReportContribution[];
  amountMinor: number;
  initialOpen?: boolean;
  net?: boolean;
}) {
  const { hiddenTransactions, compact } = useDisplayPreferences();
  const [show, setShow] = useState(false);
  const hidden = new Set(hiddenTransactions);
  const count = rows.filter(row => row.transactionKey && hidden.has(row.transactionKey)).length;
  const hasActions = rows.some(({ transactionKey }) => transactionKey);
  return (
    <details className="contributions" open={initialOpen}>
      <summary className="contributions__summary">
        <span className="contributions__name">
          {title}
          <small className={styles.count}>{rows.length.toLocaleString("en-US")} {rows.length === 1 ? "row" : "rows"}</small>
        </span>
        <span className="contributions__total">{displayAmount(amountMinor)}</span>
        <span className="contributions__chevron" aria-hidden="true" />
      </summary>
      <HiddenRowsToggle count={count} show={show} onChange={setShow} />
      {rows.length === 0 ? (
        <p className="panel-empty">No contributing transactions.</p>
      ) : (
        <table className={styles.table} data-compact={compact}>
          <caption className="sr-only">Transactions contributing to {title.toLowerCase()}</caption>
          <thead>
            <tr>
              <th scope="col">Transaction</th>
              <th className={styles.desktop} scope="col">Card</th>
              <th className={styles.desktop} scope="col">Category</th>
              <th className={styles.desktop} scope="col">Date &amp; time</th>
              <th className={styles.amount} scope="col">{net ? "Contribution" : "Amount"}</th>
              {hasActions && <th className={styles.action} scope="col"><span className="sr-only">Details</span></th>}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => {
              const concealed = row.transactionKey && hidden.has(row.transactionKey);
              if (concealed && !show) return null;
              const category = (net || row.category || row.subcategory || row.transactionKey)
                ? <TransactionCategory category={row.category} subcategory={row.subcategory} />
                : null;
              const timestamp = <TransactionTimestamp date={row.date} timeEt={row.timeEt} />;
              const status = row.status === row.type ? undefined : row.status;
              return (
                <tr key={row.key}>
                  <th scope="row">
                    {row.label}{concealed && <small> · Hidden</small>}
                    {(row.type || status) && <span className={styles.secondary}>
                      {[row.type, status].filter(Boolean).join(" · ")}
                    </span>}
                    <span className={styles.mobile}>
                      {row.cardLabel && <span>{row.cardLabel}</span>}
                      {category && <span>{category}</span>}
                      {timestamp}
                    </span>
                  </th>
                  <td className={styles.desktop}>{row.cardLabel ?? "—"}</td>
                  <td className={styles.desktop}>{category ?? "—"}</td>
                  <td className={styles.desktop}>{timestamp}</td>
                  <td className={styles.amount}>{displayAmount(row.amountMinor)}</td>
                  {hasActions && <td className={styles.action}>
                    {row.transactionKey && <TransactionOptions transactionKey={row.transactionKey} merchant={row.label} />}
                  </td>}
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
    </details>
  );
}
