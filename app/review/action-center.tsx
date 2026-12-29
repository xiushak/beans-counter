import { Suspense } from "react";
import Link from "next/link";
import { displayAmount } from "@/lib/format";
import { getReimbursementsForOwner } from "@/lib/planning/owner";
import { loadCashFlow } from "@/lib/planning/owner-cash-flow";
import { getOwnerWorkbookSource } from "@/lib/reports/owner-source";
import type { ReviewQueue } from "@/lib/review/queue";
import { getDuplicatePairsForOwner } from "@/lib/transactions/service";

function Task({ href, label, value, hint }: {
  href: string; label: string; value?: string | number; hint: string;
}) {
  const content = <>
    <span className="text-sm font-semibold underline underline-offset-4">{label}</span>
    <strong className="block text-2xl tabular-nums">{value ?? "Unknown"}</strong>
    <span className="text-sm">{hint}</span>
  </>;
  const style = "rounded-xl border border-[var(--border)] p-4 hover:border-[var(--accent)] hover:bg-[var(--accent-soft)]";
  return href.startsWith("#") ? <a className={style} href={href}>{content}</a>
    : <Link className={style} prefetch={false} href={href}>{content}</Link>;
}

async function Checking() {
  const source = await getOwnerWorkbookSource();
  const forecast = source.kind === "fixture" || source.kind === "sheets"
    ? (await loadCashFlow(undefined, source.kind === "sheets" ? source.accessToken : undefined))?.forecast : undefined;
  const missing = forecast && forecast.missingBills.length + forecast.unmatchedIncome.length + forecast.stalePending.length;
  const stale = forecast?.asOf && Date.parse(forecast.today) - Date.parse(forecast.asOf) > 30 * 86_400_000;
  const flagged = forecast && (!forecast.reliable || stale || forecast.needsReview || forecast.mismatch);
  return <Task href="/#cash-flow" label="Checking" value={!forecast ? undefined : missing || (flagged ? "Review" : "No flags")}
    hint={missing ? "Missing bills, deposits or stale pending items" : "Check the balance and forecast"} />;
}

async function Repayments() {
  const result = await getReimbursementsForOwner().catch(() => null);
  const data = result?.status === "ready" ? result.data : undefined;
  const open = data?.charges.filter(c => c.owed !== 0 || c.issue);
  return <Task href="/reimbursements" label="Open reimbursements" value={open?.length}
    hint={data?.totals.owed != null ? displayAmount(data.totals.owed) + " still owed" : "Check balances and linked receipts"} />;
}

async function Duplicates() {
  const pairs = await getDuplicatePairsForOwner().catch(() => null);
  return <Task href="#possible-duplicates" label="Possible duplicates" value={pairs?.length} hint="Compare matching purchases" />;
}

export function ActionCenter({ queue }: { queue: ReviewQueue }) {
  const ready = queue.status === "ready" && (queue.source === "fixture" || queue.decisionHistory === "available");
  const pending = ready ? queue.items.filter(i => !i.recordedDecision) : undefined;
  const refunds = pending?.filter(i => i.refundReview || i.refundLinks?.length || /refund/i.test(i.reason)).length;
  const recorded = ready ? queue.items.length - (pending?.length ?? 0) : undefined;
  return <section aria-label="Action center" className="report-panel grid gap-4">
    <div className="flex flex-wrap items-baseline justify-between gap-2">
      <h2>Needs attention{queue.source === "fixture" && " · Sample"}</h2>
      <a href="#sync-health" className="underline">Sync health and history</a>
    </div>
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      <Task href="#card-review" label="Card decisions" value={pending?.length}
        hint={ready ? "Includes " + refunds + " refund checks · " + recorded + " separate proposals recorded" : "Check the queue and decision history"} />
      {queue.source === "sheets" && <Task href="#venmo-review" label="Venmo decisions" value={queue.venmo?.items.length}
        hint="Classify payments and match receipts" />}
      <Suspense fallback={<p>Checking for duplicates…</p>}><Duplicates /></Suspense>
      <Suspense fallback={<p>Checking repayments…</p>}><Repayments /></Suspense>
      <Suspense fallback={<p>Checking bank activity…</p>}><Checking /></Suspense>
      <Task href="/transactions/statement" label="Statement comparison" value="Compare" hint="Find charges missing from either side" />
    </div>
  </section>;
}
