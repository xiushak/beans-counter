import styles from "@/app/transactions/transactions.module.css";

export type TransactionSaveFeedback = { message: string; receiptId?: string; conflict?: boolean };

export function TransactionSaveStatus({ feedback }: { feedback: TransactionSaveFeedback | null }) {
  const receiptId = feedback?.receiptId;
  return (
    <p className={receiptId ? `${styles.status} ${styles.saveSuccess}` : styles.status} role="status">
      {feedback?.message}
      {receiptId && <span key={receiptId} className={styles.pawStamp} aria-hidden="true" />}
    </p>
  );
}
