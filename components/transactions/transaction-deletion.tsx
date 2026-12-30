import { useRef, useState } from "react";
import { displayAmount } from "@/lib/format";
import type { TransactionDetail } from "@/lib/transactions/types";
import type { WorkbookEdit } from "@/lib/workbook/schema";
import { TransactionTimestamp } from "./transaction-metadata";
import { TransactionSaveStatus } from "./save-status";
import { useTransactionWrite } from "./use-transaction-write";
import styles from "./transaction-dialog.module.css";

type TransactionDeletion = NonNullable<TransactionDetail["deletion"]>;
type DeletionPayload = Extract<WorkbookEdit, { type: "transaction.deletion.set" }>["payload"];
type DeleteConfirmation = {
  payload: Extract<DeletionPayload, { deleted: true }>;
  timeEt?: string;
};

export function TransactionDeletion({ transaction, deletion, onSaved, onReload }: {
  transaction: TransactionDetail;
  deletion: TransactionDeletion;
  onSaved: (deletion: TransactionDeletion) => void;
  onReload: () => void;
}) {
  const deleteButton = useRef<HTMLButtonElement>(null);
  const restoreButton = useRef<HTMLButtonElement>(null);
  const cancelButton = useRef<HTMLButtonElement>(null);
  const [confirmation, setConfirmation] = useState<DeleteConfirmation>();
  const { write, busy, feedback, setFeedback } = useTransactionWrite();
  const expected = confirmation?.payload.expected;
  const stale = confirmation && (confirmation.payload.transactionId !== deletion.transactionId ||
    confirmation.payload.expectedRevision !== deletion.revision || expected?.date !== transaction.date ||
    expected.merchant !== transaction.merchant || expected.amountMinor !== transaction.amountMinor ||
    confirmation.timeEt !== transaction.timeEt);

  async function changeDeletion(payload: DeletionPayload) {
    const { deleted } = payload;
    const receipt = await write({
      type: "transaction.deletion.set",
      payload,
    }, deleted ? "Transaction deleted." : "Transaction restored.");
    if (receipt) {
      setConfirmation(undefined);
      onSaved({ ...deletion, deleted, canRestore: deleted && deletion.canEdit, revision: receipt.id });
      requestAnimationFrame(() => {
        if (document.activeElement === document.body) {
          (deleted ? restoreButton : deleteButton).current?.focus({ preventScroll: true });
        }
      });
    }
  }

  function toggleConfirmation(open: boolean) {
    const { date, merchant, amountMinor, timeEt } = transaction;
    setConfirmation(open ? {
      payload: {
        transactionId: deletion.transactionId,
        deleted: true,
        expectedRevision: deletion.revision,
        expected: { date, merchant, amountMinor },
      },
      timeEt,
    } : undefined);
    requestAnimationFrame(() => (open ? cancelButton : deleteButton).current?.focus());
  }

  return (
    <div className={styles.deletion}>
      {deletion.deleted ? (
        <button className="account-action" type="button" disabled={busy || !deletion.canRestore || feedback?.conflict}
          ref={restoreButton} onClick={() => void changeDeletion({
            transactionId: deletion.transactionId,
            deleted: false,
            expectedRevision: deletion.revision,
          })}>
          {busy ? "Restoring…" : "Restore transaction"}
        </button>
      ) : (
        <>
          <button className={styles.deleteButton} type="button" ref={deleteButton}
            disabled={!deletion.canEdit || busy} aria-expanded={Boolean(confirmation)}
            onClick={() => toggleConfirmation(!confirmation)}>
            Delete transaction
          </button>
          {confirmation && expected && (
            <div className={styles.confirm}>
              <p>Delete <strong>{expected.merchant}</strong> for <strong>{displayAmount(expected.amountMinor)}</strong> on{" "}
                <TransactionTimestamp date={expected.date} timeEt={confirmation.timeEt} />?</p>
              {deletion.transactionId.startsWith("bank-") &&
                <p>This removes the entry from spending. Your bank history and checking balance stay unchanged.</p>}
              {stale && <p role="status">The transaction changed. Cancel and review the updated details.</p>}
              <div className="flex flex-wrap gap-2">
                <button className="account-action" type="button" disabled={busy} ref={cancelButton}
                  onClick={() => toggleConfirmation(false)}>Cancel</button>
                <button className={`${styles.deleteButton} ${styles.confirmDelete}`} type="button"
                  disabled={!deletion.canEdit || busy || stale || feedback?.conflict}
                  onClick={() => void changeDeletion(confirmation.payload)}>{busy ? "Deleting…" : "Confirm delete"}</button>
              </div>
            </div>
          )}
        </>
      )}
      <TransactionSaveStatus feedback={feedback} />
      {feedback?.conflict && <button className="account-action" type="button" onClick={() => {
        if (confirmation) toggleConfirmation(false);
        setFeedback(null);
        onReload();
      }}>Reload transaction</button>}
    </div>
  );
}
