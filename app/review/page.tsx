import { ActionCenter } from "./action-center";
import { PossibleDuplicates } from "./possible-duplicates";
import { SyncHealth } from "./sync-health";
import { ThemeImage } from "@/lib/themes/provider";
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
          <h1>Action center</h1>
          <span className={styles.trail} aria-hidden="true">
            {[0, 1, 2, 3].map(step => (
              <ThemeImage key={step} art="print" alt="" width={25} height={25} />
            ))}
          </span>
        </div>
        <ActionCenter queue={queue} />
        <Suspense fallback={<p>Checking import status…</p>}><SyncHealth queue={queue} /></Suspense>
        <Suspense fallback={<p>Looking for matching charges…</p>}><PossibleDuplicates /></Suspense>
        {queue.source === "sheets" && <div id="venmo-review"><VenmoPanel categories={queue.categories ?? []} queue={queue.venmo} writable={!!queue.canRecord} /></div>}
        <TransactionDialogProvider>
          <ReviewPanel queue={queue} />
        </TransactionDialogProvider>
      </main>
    </>
  );
}
