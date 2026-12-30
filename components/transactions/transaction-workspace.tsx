"use client";

import { CreateSubscription } from "./create-subscription";
import { canStartSubscription, isCheckingExpense } from "@/lib/planning/checking-subscriptions";
import { TransactionTimeline } from "./transaction-timeline";
import { TransactionVisibility } from "./visibility";
import { ManualExpense } from "./manual-expense";
import { PaymentForm } from "./payment-form";
import { SplitForm } from "./split-form";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { useState } from "react";
import { displayAmount, displayCard } from "@/lib/format";
import type { TransactionDetail } from "@/lib/transactions/types";
import styles from "@/app/transactions/transactions.module.css";
import dialogStyles from "./transaction-dialog.module.css";
import { TransactionCategoryForm } from "./transaction-category-form";
import { RefundForm } from "./refund-form";
import { RefundLinks } from "./refund-links";
import { TransactionDeletion } from "./transaction-deletion";
import { TransactionEditor } from "./transaction-editor";
import { TransactionCategory, TransactionTimestamp } from "./transaction-metadata";
import { ReimbursementAmounts, TransactionReimbursementForm } from "./transaction-reimbursement-form";

export function TransactionWorkspace({ transaction, onSaved, onReload, showTimestamp = true }: {
  transaction: TransactionDetail;
  onSaved?: () => void;
  onReload?: () => void;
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
  const [lastCategory, setLastCategory] = useState(editableCategory);
  const [lastEditor, setLastEditor] = useState(editor);
  // A partial read can briefly omit a section. Its last snapshot retains the draft while saving is disabled.
  if (editableCategory && editableCategory !== lastCategory) setLastCategory(editableCategory);
  if (editor && editor !== lastEditor) setLastEditor(editor);
  const categorySnapshot = editableCategory ?? lastCategory;
  const editorSnapshot = editor ?? lastEditor;
  const editableReimbursement = reimbursement?.canEdit || reimbursement?.canClear;
  const editable = !deletion?.deleted && Boolean(transaction.manualCategories || editableCategory || editor || editableReimbursement || deletion?.canEdit);
  const refresh = onSaved ?? router.refresh;
  const reload = onReload ?? router.refresh;

  return (
    <div className={dialogStyles.workspace}>
      {deletion?.deleted && <p role="status" className={styles.notice}>This transaction is deleted.</p>}
      {!deletion?.deleted && !editable && <p className={styles.muted}>Editing is unavailable for this transaction.</p>}
      {!deletion?.deleted && transaction.payment && <PaymentForm key={transaction.payment.revision} editor={transaction.payment} amount={transaction.amountMinor} status={transaction.status} dining={/dining out|restaurant|food delivery/i.test(transaction.category ?? "")} onSaved={refresh} onReload={reload} />}
      <section className={styles.panel} aria-label="Transaction details">
        <dl className={styles.details}>
          {showTimestamp && <div><dt>Date and time</dt><dd><TransactionTimestamp date={transaction.date} timeEt={transaction.timeEt} /></dd></div>}
          <div><dt>{transaction.manual || isCheckingExpense(transaction) ? "Account" : "Card"}</dt><dd>{displayCard(transaction.card, transaction.cardEnding)}</dd></div>
          <div><dt>Type</dt><dd>{transaction.type}</dd></div>
          {(!transaction.payment || deletion?.deleted) && <div><dt>Status</dt><dd>{transaction.status ?? "Unspecified"}</dd></div>}
          <div><dt>Category</dt><dd><TransactionCategory category={transaction.category} subcategory={transaction.subcategory} /></dd></div>
          {!deletion?.deleted && editorSnapshot ? (
            <TransactionEditor editor={editorSnapshot} available={Boolean(editor)} onSaved={refresh} onReload={reload} />
          ) : <>
            {transaction.tags && <div><dt>Tags</dt><dd>{transaction.tags}</dd></div>}
            <div className={styles.wide}>
              <dt>Memo</dt>
              <dd>
                <p className={styles.memo}>{transaction.memo || "No memo"}</p>
                {!deletion?.deleted && !transaction.manual && <>
                  <p className={styles.muted}>{transaction.memoUnavailable}</p>
                  <Link className={styles.textLink} href="/settings" prefetch={false}>Workbook settings</Link>
                </>}
              </dd>
            </div>
          </>}
        </dl>
        {!deletion?.deleted && canStartSubscription(transaction) &&
          <CreateSubscription key={transaction.key} transactionKey={transaction.key} onSaved={refresh} />}
        {!deletion?.deleted && <TransactionVisibility transactionKey={transaction.key} />}
        {!deletion?.deleted && transaction.reimbursementRelated?.map(related => (
          <p key={related.key}>{transaction.type === "Credit" ? "Allocated to" : "Allocated from"}{" "}
            <Link className="underline" target="_blank" rel="noopener noreferrer" prefetch={false}
              href={`/transactions/${related.key}`}>
              {related.merchant} · <TransactionTimestamp date={related.date} /> · {displayAmount(related.amountMinor)}
              <span className="sr-only"> (opens in a new tab)</span>
            </Link>
          </p>
        ))}
        {!deletion?.deleted && <RefundLinks links={transaction.refundLinks} />}
        {!deletion?.deleted && transaction.refundEditor && <RefundForm editor={transaction.refundEditor} onSaved={refresh} onReload={reload} />}
        {transaction.sources.length > 0 && <ul className={styles.sources} aria-label="Source evidence">
          {transaction.sources.map((source) => <li key={source.href}>
            <a className={styles.textLink} href={source.href} target="_blank" rel="noreferrer">{source.label}</a>
          </li>)}
        </ul>}
      </section>
      {transaction.manual && transaction.manualCategories && <ManualExpense key={transaction.manual.revision}
        entry={transaction.manual} categories={transaction.manualCategories} onSaved={refresh} />}
      {!transaction.manual && !deletion?.deleted && categorySnapshot && (
        <section id="one-off-category" className={styles.panel} aria-label="Category">
          <h2>Category</h2>
          <TransactionCategoryForm editor={categorySnapshot} available={Boolean(editableCategory)} category={transaction.category}
            subcategory={transaction.subcategory} onSaved={refresh} onReload={reload} />
        </section>
      )}
      {!transaction.manual && !deletion?.deleted && !categorySnapshot && (
        <section id="one-off-category" className={styles.panel} aria-label="Category">
          <h2>Category</h2>
          {transaction.categoryEditor?.kind === "connect" ? (
            <p><Link className="underline" href="/settings" prefetch={false}>Set up workbook editing</Link> to assign or create categories.</p>
          ) : transaction.categoryEditor?.kind === "unidentified" ? (
            <p>This transaction needs a unique email reference before its category can be changed.</p>
          ) : <>
            <p role="status">Category editing is unavailable for this transaction.</p>
            <button className="account-action" type="button" onClick={reload}>Reload category details</button>
          </>}
        </section>
      )}
      {!deletion?.deleted && editableCategory && (editableCategory.split ?
        <SplitForm editor={editableCategory.split} amount={transaction.amountMinor} options={editableCategory.options} onSaved={refresh} onReload={reload} />
        : <p className={styles.muted}>Split table unavailable. Check Transaction Review and Budget Data.</p>)}
      {reimbursement && (editableReimbursement || reimbursement.issue || reimbursement.source !== "none") && (
        <section className={styles.panel} aria-label="Reimbursement">
          <h2>Reimbursement</h2>
          {!deletion?.deleted && editableReimbursement ? (
            <TransactionReimbursementForm reimbursement={reimbursement} onSaved={refresh} onReload={reload} />
          ) : <>
            {reimbursement.issue && <p className={styles.muted}>The reimbursement balance could not be verified.</p>}
            <ReimbursementAmounts reimbursement={reimbursement} />
          </>}
        </section>
      )}
      <TransactionTimeline transaction={transaction} />
      {!transaction.manual && (deletion ? (
        <TransactionDeletion transaction={transaction} deletion={deletion} onReload={reload} onSaved={(result) => {
          setConfirmedDeletion({ previousRevision: transaction.deletion?.revision, result });
          refresh();
        }} />
      ) : <button type="button" className={dialogStyles.deleteButton} disabled>Delete transaction</button>)}
    </div>
  );
}
