import { PawStamp } from "@/lib/delights/paw-stamp";
import styles from "@/app/transactions/transactions.module.css";

export type TransactionSaveFeedback = { message: string; receiptId?: string; conflict?: boolean };

export function TransactionSaveStatus({ feedback }: { feedback: TransactionSaveFeedback | null }) {
  const receiptId = feedback?.receiptId;
  return (
    <p className={styles.status} role="status">
      {feedback?.message}
      {receiptId && <PawStamp key={receiptId} />}
    </p>
  );
}
