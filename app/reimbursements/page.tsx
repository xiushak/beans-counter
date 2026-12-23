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
  return (
    <PlanningPage current="/reimbursements" title={title} sample={result.source === "fixture"}>
      {charges.length > 0 && (
        <dl className="grid grid-cols-2 gap-3">
          <div className="report-panel">
            <dt className="text-sm font-semibold">Received</dt>
            <dd className="mt-2 text-xl font-semibold"><PlanningAmount value={totals.received} /></dd>
          </div>
          <div className="report-panel">
            <dt className="text-sm font-semibold">Still owed</dt>
            <dd className="mt-2 text-xl font-semibold">
              {totals.owed === null ? <span className="text-sm font-normal">No amounts recorded</span> : <PlanningAmount value={totals.owed} />}
            </dd>
          </div>
        </dl>
      )}
      <TransactionDialogProvider>
        <section className="report-panel">
          <h2>Reimbursement balances</h2>
          <p className="report-panel__description">Balances use linked workbook payments or the amounts recorded on the transaction.</p>
          {charges.length ? (
            <PlanningTable label="Reimbursement balances" headers={["Charge", "Original", "Expected back", "Received", "Still owed", "Net paid", "Status"]}>
              {charges.map((charge) => (
                <tr key={charge.key}>
                  <th scope="row">
                    <div className="flex flex-wrap items-center gap-x-2">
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
                  </th>
                  <td><PlanningAmount value={charge.original} /></td>
                  <td><PlanningAmount value={charge.expected} /></td>
                  <td><PlanningAmount value={charge.received} /></td>
                  <td><PlanningAmount value={charge.owed} /></td>
                  <td><PlanningAmount value={charge.net} /></td>
                  <td>
                    {charge.issue === "workbook" ? "Balance unavailable" : charge.status || "—"}
                    {charge.manuallyTracked && <small className="block">Manual balance</small>}
                    {charge.issue === "manual" && <small className="block">Manual override needs review</small>}
                  </td>
                </tr>
              ))}
            </PlanningTable>
          ) : <p className="panel-empty">There are no reimbursements in the workbook.</p>}
        </section>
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
    </PlanningPage>
  );
}
