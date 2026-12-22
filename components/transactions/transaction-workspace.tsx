"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { displayAmount } from "@/lib/format";
import { reimbursementBalance } from "@/lib/transactions/reimbursement-data";
import type { TransactionDetail } from "@/lib/transactions/types";
import styles from "@/app/transactions/transactions.module.css";
import dialogStyles from "./transaction-dialog.module.css";
import { TransactionCategoryForm } from "./transaction-category-form";
import { TransactionDeletion } from "./transaction-deletion";
import { TransactionEditor } from "./transaction-editor";
import { TransactionCategory, TransactionTimestamp } from "./transaction-metadata";
import { TransactionReimbursementForm } from "./transaction-reimbursement-form";

export function TransactionWorkspace({ transaction, onSaved, showTimestamp = true }: {
  transaction: TransactionDetail;
  onSaved?: () => void;
  showTimestamp?: boolean;
}) {
  const router = useRouter();
  const [confirmedDeletion, setConfirmedDeletion] = useState<{
    previousRevision: string | undefined;
    result: NonNullable<TransactionDetail["deletion"]>;
  }>();
  const deletion = confirmedDeletion && confirmedDeletion.previousRevision === transaction.deletion?.revision
    ? confirmedDeletion.result
    : transaction.deletion;
  const editableCategory = transaction.categoryEditor?.kind === "ready" ? transaction.categoryEditor : undefined;
  const { reimbursement, editor } = transaction;
  const balance = reimbursement && reimbursementBalance(
    transaction.amountMinor, reimbursement.expectedMinor ?? 0, reimbursement.receivedMinor ?? 0,
  );
  const editable = !deletion?.deleted && Boolean(editableCategory || editor || reimbursement?.canEdit || deletion?.canEdit);

  function refresh() {
    router.refresh();
    onSaved?.();
  }

  return (
    <div className={dialogStyles.workspace}>
      {deletion?.deleted && <p role="status" className={styles.notice}>This transaction is deleted.</p>}
      {!deletion?.deleted && !editable && <p className={styles.muted}>Editing is unavailable for this transaction.</p>}
      <section className={styles.panel} aria-label="Transaction details">
        <dl className={styles.details}>
          {showTimestamp && <div><dt>Date and time</dt><dd><TransactionTimestamp date={transaction.date} timeEt={transaction.timeEt} /></dd></div>}
          <div><dt>Card</dt><dd>{transaction.card}{transaction.cardEnding && ` ending in ${transaction.cardEnding}`}</dd></div>
          <div><dt>Type</dt><dd>{transaction.type}</dd></div>
          <div><dt>Status</dt><dd>{transaction.status ?? "Unspecified"}</dd></div>
          <div><dt>Category</dt><dd><TransactionCategory category={transaction.category} subcategory={transaction.subcategory} /></dd></div>
          {transaction.tags && <div><dt>Tags</dt><dd>{transaction.tags}</dd></div>}
          {transaction.memo && <div className={styles.wide}><dt>Memo</dt><dd className={styles.memo}>{transaction.memo}</dd></div>}
        </dl>
        {transaction.sources.length > 0 && <ul className={styles.sources} aria-label="Source evidence">
          {transaction.sources.map((source) => <li key={source.href}>
            <a className={styles.textLink} href={source.href} target="_blank" rel="noreferrer">{source.label}</a>
          </li>)}
        </ul>}
      </section>
      {!deletion?.deleted && editableCategory && (
        <section id="one-off-category" className={styles.panel} aria-label="Category">
          <h2>Category</h2>
          <TransactionCategoryForm editor={editableCategory} category={transaction.category}
            subcategory={transaction.subcategory} onSaved={refresh} />
        </section>
      )}
      {reimbursement && balance && (reimbursement.canEdit || reimbursement.expectedMinor !== null || reimbursement.receivedMinor !== null) && (
        <section className={styles.panel} aria-label="Reimbursement">
          <h2>Reimbursement</h2>
          {!deletion?.deleted && reimbursement.canEdit ? (
            <TransactionReimbursementForm reimbursement={reimbursement} chargeMinor={transaction.amountMinor} onSaved={refresh} />
          ) : (
            <dl className={styles.details}>
              {reimbursement.expectedMinor !== null && <div><dt>Expected back</dt><dd>{displayAmount(reimbursement.expectedMinor)}</dd></div>}
              {reimbursement.receivedMinor !== null && <div><dt>Received</dt><dd>{displayAmount(reimbursement.receivedMinor)}</dd></div>}
              {reimbursement.expectedMinor !== null && (
                <div><dt>Still owed</dt><dd>{displayAmount(balance.owed)}</dd></div>
              )}
              {reimbursement.receivedMinor !== null && (
                <div><dt>Net paid</dt><dd>{displayAmount(balance.net)}</dd></div>
              )}
            </dl>
          )}
        </section>
      )}
      {!deletion?.deleted && editor && (
        <section className={styles.panel} aria-label="Corrections">
          <h2>Corrections</h2>
          {editor.edited && <p className={styles.muted}>Edited in Beans Counter</p>}
          <TransactionEditor editor={editor} onSaved={refresh} />
        </section>
      )}
      {deletion ? (
        <TransactionDeletion transaction={transaction} deletion={deletion} onSaved={(result) => {
          setConfirmedDeletion({ previousRevision: transaction.deletion?.revision, result });
          refresh();
        }} />
      ) : <button type="button" className={dialogStyles.deleteButton} disabled>Delete transaction</button>}
    </div>
  );
}
