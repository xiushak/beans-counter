import { BeansproutLoading } from "@/lib/delights/beansprout-loading";
import { Suspense } from "react";
import { redirect } from "next/navigation";
import { TransactionDialogProvider } from "@/components/transactions/transaction-dialog";
import { WorkspaceNav } from "@/components/workspace-nav";
import { getOwnerReviewQueue } from "@/lib/review/owner-queue";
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
      <main className="dashboard-frame dashboard">
        <div className="dashboard__intro"><h1>Transaction review</h1></div>
        {queue.source === "sheets" && <VenmoPanel queue={queue.venmo} writable={!!queue.canRecord} />}
        <TransactionDialogProvider>
          <ReviewPanel queue={queue} />
        </TransactionDialogProvider>
      </main>
    </>
  );
}
