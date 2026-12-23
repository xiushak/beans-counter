import { BeansproutLoading } from "@/lib/delights/beansprout-loading";
import { Suspense } from "react";
import { redirect } from "next/navigation";
import { TransactionDialogProvider } from "@/components/transactions/transaction-dialog";
import { WorkspaceNav } from "@/components/workspace-nav";
import { getOwnerReviewQueue } from "@/lib/review/owner-queue";
import styles from "./review-panel.module.css";
import { VenmoPanel } from "./venmo-panel";
import { ReviewPanel } from "./review-panel";

export default function ReviewPage() {
  return <Suspense fallback={<BeansproutLoading label="Loading transaction review…" />}><OwnerReview /></Suspense>;
}

async function OwnerReview() {
  const queue = await getOwnerReviewQueue();
  if (!queue) redirect("/sign-in");
  return (
    <>
      <WorkspaceNav current="/review" />
      <main className={`dashboard-frame dashboard ${styles.page}`}>
        <div className="dashboard__intro">
          <h1>Transaction review</h1>
          <svg aria-hidden="true" className={styles.trail} viewBox="0 0 144 48" fill="currentColor">
            {[0, 1, 2, 3].map(step => (
              <g key={step} transform={`translate(${18 + step * 36} ${step % 2 ? 15 : 33}) rotate(${step % 2 ? 80 : 58})`}>
                <path d="M-7 5 Q0 -8 7 5 Q10 12 0 9 Q-10 12 -7 5" />
                <ellipse cx="-9" cy="-3" rx="2.5" ry="3.5" />
                <ellipse cx="-3" cy="-8" rx="2.5" ry="4" />
                <ellipse cx="3" cy="-8" rx="2.5" ry="4" />
                <ellipse cx="9" cy="-3" rx="2.5" ry="3.5" />
              </g>
            ))}
          </svg>
        </div>
        {queue.source === "sheets" && <VenmoPanel queue={queue.venmo} writable={!!queue.canRecord} />}
        <TransactionDialogProvider>
          <ReviewPanel queue={queue} />
        </TransactionDialogProvider>
      </main>
    </>
  );
}
