import Link from "next/link";
import { Suspense } from "react";
import { redirect } from "next/navigation";
import { WorkspaceNav } from "@/components/workspace-nav";
import { getOwnerReviewQueue } from "@/lib/review/owner-queue";
import { ReviewPanel } from "./review-panel";

export default function ReviewPage() {
  return <Suspense fallback={<p role="status">Loading transaction review…</p>}><OwnerReview /></Suspense>;
}

async function OwnerReview() {
  const queue = await getOwnerReviewQueue();
  if (!queue) redirect("/sign-in");
  return (
    <>
      <WorkspaceNav />
      <main className="dashboard-frame dashboard">
        <div className="dashboard__intro"><h1>Transaction review</h1></div>
        {queue.status === "unavailable" ? <section className="report-panel"><h2>Review queue unavailable</h2>
          <p className="report-panel__description">The workbook queue could not be read. <Link className="underline" href="/" prefetch={false}>Check your Google Sheets connection</Link>.</p>
        </section> : <ReviewPanel queue={queue} />}
      </main>
    </>
  );
}
