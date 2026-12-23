import { BeansproutLine } from "@/components/beansprout-line";
import styles from "@/app/transactions/transactions.module.css";

export type TransactionSaveFeedback = { message: string; receiptId?: string; conflict?: boolean };

export function TransactionSaveStatus({ feedback }: { feedback: TransactionSaveFeedback | null }) {
  const receiptId = feedback?.receiptId;
  return (
    <p className={styles.status} role="status">
      {feedback?.message}
      {receiptId && <span key={receiptId} className={styles.approval} aria-hidden="true">
        <svg className={styles.pawStamp} viewBox="0 0 40 40" fill="currentColor">
          <circle cx="20" cy="20" r="18" fill="none" stroke="currentColor" strokeWidth="1.5" />
          <ellipse cx="9" cy="17" rx="3" ry="4" transform="rotate(-24 9 17)" />
          <ellipse cx="16" cy="11" rx="3" ry="4.5" />
          <ellipse cx="24" cy="11" rx="3" ry="4.5" />
          <ellipse cx="31" cy="17" rx="3" ry="4" transform="rotate(24 31 17)" />
          <path d="M20 17C16 17 10 25 11 29C12 34 17 30 20 30S28 34 29 29C30 25 24 17 20 17Z" />
        </svg>
        <BeansproutLine scene="saved" />
      </span>}
    </p>
  );
}
