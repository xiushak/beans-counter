import { BeansproutLoading } from "@/lib/delights/beansprout-loading";
import { Suspense } from "react";
import { redirect } from "next/navigation";
import {
  PlanningAmount, PlanningDate, PlanningPage, PlanningTable, PlanningUnavailable,
} from "@/components/planning";
import { getSubscriptionsForOwner } from "@/lib/planning/owner";

const title = "Bills & subscriptions";

export default function SubscriptionsPage() {
  return (
    <Suspense fallback={<BeansproutLoading label="Loading bills and subscriptions…" />}>
      <OwnerSubscriptions />
    </Suspense>
  );
}

async function OwnerSubscriptions() {
  const result = await getSubscriptionsForOwner();
  if (result.status === "signed-out") redirect("/sign-in");
  if (result.status === "unavailable") {
    return <PlanningPage current="/subscriptions" title={title}><PlanningUnavailable /></PlanningPage>;
  }

  const { bills, detected } = result.data;
  return (
    <PlanningPage current="/subscriptions" title={title} sample={result.source === "fixture"}>
      <section className="report-panel">
        <h2>Confirmed schedule</h2>
        {bills.length ? (
          <PlanningTable label="Confirmed bill schedule" headers={["Bill", "Amount", "Frequency", "Next date", "Account", "Status"]}>
            {bills.map((bill) => (
              <tr key={bill.key}>
                <th scope="row">{bill.name}{bill.notes && <p className="panel-empty font-normal">{bill.notes}</p>}</th>
                <td><PlanningAmount value={bill.amount} />{bill.direction && <p className="panel-empty">{bill.direction}</p>}</td>
                <td>{bill.frequency || "—"}</td>
                <td><PlanningDate value={bill.nextDate} /></td>
                <td>{[bill.cashAccount, bill.card].filter(Boolean).join(" · ") || "—"}</td>
                <td>{bill.status || "—"}{!bill.included && <p className="panel-empty">Excluded from schedule</p>}</td>
              </tr>
            ))}
          </PlanningTable>
        ) : <p className="panel-empty">There are no confirmed bills in the workbook schedule.</p>}
      </section>
      <section className="report-panel">
        <h2>Detected recurring charges</h2>
        <p className="report-panel__description">The workbook flags these services from card alerts and email evidence.</p>
        {detected.length ? (
          <PlanningTable label="Detected recurring charges" headers={["Service", "Card alerts", "Email evidence", "Cadence", "Stated renewal", "Status"]}>
            {detected.map((service) => (
              <tr key={service.key}>
                <th scope="row">{service.name}</th>
                <td>
                  <p>{service.alerts === null ? "—" : service.alerts + (service.alerts === 1 ? " alert" : " alerts")}</p>
                  {service.average !== null && <p className="panel-empty">Average <PlanningAmount value={service.average} /></p>}
                  {service.lastAlert && <p className="panel-empty">Latest <PlanningDate value={service.lastAlert} /></p>}
                </td>
                <td>
                  <PlanningDate value={service.lastEmail} />
                  {service.emailAmount !== null && <p className="panel-empty"><PlanningAmount value={service.emailAmount} /></p>}
                </td>
                <td>{service.frequency || "—"}</td>
                <td>
                  <PlanningDate value={service.nextRenewal} />
                  {service.renewalPrice !== null && <p className="panel-empty"><PlanningAmount value={service.renewalPrice} /></p>}
                </td>
                <td>{service.status || "—"}</td>
              </tr>
            ))}
          </PlanningTable>
        ) : <p className="panel-empty">There are no detected recurring charges in the workbook.</p>}
      </section>
    </PlanningPage>
  );
}
