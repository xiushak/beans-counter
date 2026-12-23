import { BeansproutPortrait } from "@/lib/delights/beansprout-portrait";
import { EasterEggs } from "@/lib/delights/easter-eggs/easter-eggs";
import { SurprisePaw } from "@/lib/delights/surprise-paw";
import tail from "@/lib/delights/tail.module.css";
import { displayAmount } from "@/lib/format";
import { BeansproutLoading } from "@/lib/delights/beansprout-loading";
import { Suspense } from "react";
import { redirect } from "next/navigation";
import {
  PlanningAmount, PlanningDate, PlanningPage, PlanningTable, PlanningUnavailable,
} from "@/components/planning";
import { TransactionDialogProvider, TransactionOptions } from "@/components/transactions/transaction-dialog";
import { TransactionCategory, TransactionTimestamp } from "@/components/transactions/transaction-metadata";
import { getReimbursementsForOwner } from "@/lib/planning/owner";

const title = "Reimbursements & splits";

export default function ReimbursementsPage() {
  return (
    <Suspense fallback={<BeansproutLoading label="Loading reimbursements and splits…" animation="curled" />}>
      <OwnerReimbursements />
    </Suspense>
  );
}

async function OwnerReimbursements() {
  const result = await getReimbursementsForOwner();
  if (result.status === "signed-out") redirect("/sign-in");
  if (result.status === "unavailable") {
    return <PlanningPage current="/reimbursements" title={title}><PlanningUnavailable /></PlanningPage>;
  }

  const { totals, charges, splits } = result.data;
  const open: typeof charges = [];
  const completed: typeof charges = [];
  for (const charge of charges) {
    if (charge.owed === 0 && !charge.issue) completed.push(charge);
    else open.push(charge);
  }

  function balances(items: typeof charges) {
    return (
      <ul className="divide-y divide-(--border)">
        {items.map((charge) => (
          <li key={charge.key} className="grid gap-3 py-4 last:pb-0 lg:grid-cols-[1fr_2fr] lg:items-center">
            <div className="min-w-0 wrap-anywhere">
              <div className="flex flex-wrap items-center gap-x-2 font-semibold">
                <span>{charge.merchant || "Unlabeled charge"}</span>
                {charge.transactionKey && <TransactionOptions transactionKey={charge.transactionKey} merchant={charge.merchant} />}
              </div>
              <p className="panel-empty font-normal">
                {charge.transactionKey && charge.date
                  ? <TransactionTimestamp date={charge.date} timeEt={charge.timeEt} />
                  : <PlanningDate value={charge.date} />}
              </p>
              {charge.transactionKey && <div className="font-normal">
                <TransactionCategory category={charge.category} subcategory={charge.subcategory} />
              </div>}
              <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-(--muted)">
                <span className="rounded-full bg-(--surface-soft) px-2.5 py-1 font-semibold text-(--accent)">
                  {charge.issue === "workbook" ? "Balance unavailable" : charge.status || "No status"}
                </span>
                {charge.manuallyTracked && <span>Manual balance</span>}
                {charge.issue === "manual" && <span>Manual override needs review</span>}
              </div>
            </div>
            <dl className="grid grid-cols-[repeat(auto-fit,minmax(6rem,1fr))] gap-3 text-sm sm:text-right">
              {Object.entries({
                Original: charge.original,
                "Expected back": charge.expected,
                Received: charge.received,
                "Net paid": charge.net,
                "Still owed": charge.owed,
              }).map(([label, value]) => (
                <div key={label}>
                  <dt className="text-xs text-(--muted)">{label}</dt>
                  <dd className={label === "Still owed" ? "font-bold text-(--accent)" : "font-medium"}>
                    <PlanningAmount value={value} />
                  </dd>
                </div>
              ))}
            </dl>
          </li>
        ))}
      </ul>
    );
  }

  return (
    <PlanningPage current="/reimbursements" title={title} sample={result.source === "fixture"}>
      <div className="grid grid-cols-1 gap-[1.1rem]">
        {charges.length > 0 && (
          <div className="grid gap-[1.1rem] md:grid-cols-2">
            <EasterEggs />
            <article className={`metric-card metric-card--emphasis ${tail.flick}`}>
              <SurprisePaw />
              <h2>Still owed</h2>
              <p className="metric-card__amount">{totals.owed === null ? "—" : displayAmount(totals.owed)}</p>
              <p className="metric-card__description">
                {totals.owed === null ? "No amounts recorded" : open.length === 0 ? "All caught up!" :
                  `${open.length} open reimbursement${open.length === 1 ? "" : "s"}`}
              </p>
            </article>
            <article className="metric-card flex flex-wrap items-center justify-between gap-x-3">
              <div className="min-w-0">
                <h2>Received</h2>
                <p className="metric-card__amount text-(--accent)">
                  {totals.received === null ? "—" : displayAmount(totals.received)}
                </p>
                <p className="metric-card__description">
                  {totals.received === null ? "No amounts recorded" : `${completed.length} of ${charges.length} completed`}
                </p>
              </div>
              <div className="ml-auto w-[clamp(6rem,12vw,8rem)]">
                <BeansproutPortrait filterKey="reimbursements" />
              </div>
            </article>
          </div>
        )}
        <TransactionDialogProvider>
          <section className="report-panel">
            <h2>Open reimbursements ({open.length})</h2>
            {open.length ? (
              <>
                <p className="report-panel__description">Balances use linked workbook payments or amounts recorded on the transaction.</p>
                {balances(open)}
              </>
            ) : <p className="panel-empty">{completed.length ? "All caught up!" : "There are no reimbursements in the workbook."}</p>}
          </section>
          {completed.length > 0 && (
            <details className="report-panel">
              <summary className="cursor-pointer text-lg font-bold tracking-tight marker:text-(--accent)">
                Completed ({completed.length})
                <span aria-hidden="true" className="ml-3 inline-block size-10 align-middle bg-[url('/delights/beansprout-loaf.webp')] bg-contain bg-center bg-no-repeat" />
              </summary>
              {balances(completed)}
            </details>
          )}
        </TransactionDialogProvider>
        <section className="report-panel">
          <h2>Split allocations</h2>
          {splits.length ? (
            <PlanningTable label="Transaction split allocations" headers={["Transaction ID", "Signed amount", "Category", "Subcategory", "Tag", "Status"]}>
              {splits.map((split) => (
                <tr key={split.key}>
                  <th scope="row" className="break-all">{split.transactionId}</th>
                  <td><PlanningAmount value={split.amount} /></td>
                  <td>{split.category || "—"}</td>
                  <td>{split.subcategory || "—"}</td>
                  <td>{split.tag || "—"}</td>
                  <td>{split.status || "—"}</td>
                </tr>
              ))}
            </PlanningTable>
          ) : <p className="panel-empty">There are no split allocations in the workbook.</p>}
        </section>
      </div>
    </PlanningPage>
  );
}
