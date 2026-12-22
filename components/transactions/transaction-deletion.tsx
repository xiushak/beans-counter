import { useRef, useState } from "react";
import { displayAmount } from "@/lib/format";
import type { TransactionDetail } from "@/lib/transactions/types";
import { TransactionTimestamp } from "./transaction-metadata";
import { TransactionSaveStatus } from "./save-status";
import { useTransactionWrite } from "./use-transaction-write";
import styles from "./transaction-dialog.module.css";

type TransactionDeletion = NonNullable<TransactionDetail["deletion"]>;

export function TransactionDeletion({ transaction, deletion, onSaved }: {
  transaction: TransactionDetail;
  deletion: TransactionDeletion;
  onSaved: (deletion: TransactionDeletion) => void;
}) {
  const deleteButton = useRef<HTMLButtonElement>(null);
  const cancelButton = useRef<HTMLButtonElement>(null);
  const [confirm, setConfirm] = useState(false);
  const { write, busy, feedback } = useTransactionWrite();

  async function changeDeletion(deleted: boolean) {
    const receipt = await write({
      type: "transaction.deletion.set",
      payload: { transactionId: deletion.transactionId, deleted, expectedRevision: deletion.revision },
    }, deleted ? "Transaction deleted." : "Transaction restored.");
    if (receipt) {
      setConfirm(false);
      onSaved({ ...deletion, deleted, canRestore: deleted && deletion.canEdit, revision: receipt.id });
    }
  }

  function toggleConfirmation(open: boolean) {
    setConfirm(open);
    requestAnimationFrame(() => (open ? cancelButton : deleteButton).current?.focus());
  }

  return (
    <div className={styles.deletion}>
      {deletion.deleted ? (
        <button className="account-action" type="button" disabled={busy || !deletion.canRestore}
          onClick={() => void changeDeletion(false)}>
          {busy ? "Restoring…" : "Restore transaction"}
        </button>
      ) : (
        <>
          <button className={styles.deleteButton} type="button" ref={deleteButton}
            disabled={!deletion.canEdit || busy} aria-expanded={confirm} onClick={() => toggleConfirmation(!confirm)}>
            Delete transaction
          </button>
          {confirm && (
            <div className={styles.confirm}>
              <p>Delete <strong>{transaction.merchant}</strong> for <strong>{displayAmount(transaction.amountMinor)}</strong> on{" "}
                <TransactionTimestamp date={transaction.date} timeEt={transaction.timeEt} />?</p>
              <div className="flex flex-wrap gap-2">
                <button className="account-action" type="button" disabled={busy} ref={cancelButton}
                  onClick={() => toggleConfirmation(false)}>Cancel</button>
                <button className={`${styles.deleteButton} ${styles.confirmDelete}`} type="button" disabled={!deletion.canEdit || busy}
                  onClick={() => void changeDeletion(true)}>{busy ? "Deleting…" : "Confirm delete"}</button>
              </div>
            </div>
          )}
        </>
      )}
      <TransactionSaveStatus feedback={feedback} />
    </div>
  );
}
