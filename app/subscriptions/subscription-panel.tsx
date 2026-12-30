"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { TransactionTimestamp } from "@/components/transactions/transaction-metadata";
import { displayAmount, displayDay } from "@/lib/format";
import { subscriptionCosts } from "@/lib/planning/subscription-costs";
import type { SubscriptionData } from "@/lib/planning/subscriptions";
import type { SubscriptionChange } from "@/lib/workbook/schema";
import { saveWorkbookEdit } from "@/lib/workbook/save";
import { ScheduleForm } from "@/components/schedule-form";
import { dismissalReasons } from "@/lib/planning/schedule";
import { linkable } from "@/lib/planning/eligibility";
import { paymentMatcher, linkedTransactions, normalize, serviceKey } from "@/lib/planning/matching";
import { FilingRoom, useDrawer } from "@/lib/delights/subscriptions/history-drawer";
import { Keeper, useOfficeMotion } from "@/lib/delights/subscriptions/keeper";
import { RecurringDetective, CaughtUpCat, FilingCabinet, useOfficeReceipt } from "@/lib/delights/subscriptions/office";
import { ScheduleViews, PaydayDelivery } from "@/lib/delights/subscriptions/views";
import styles from "./subscriptions.module.css";

type Save = (change: SubscriptionChange) => Promise<boolean>;


function preview(data: SubscriptionData, change: SubscriptionChange): SubscriptionData {
  if (change.action === "add") {
    const bill = { ...change, key: Math.max(-1, ...data.bills.map(b => b.key)) + 1, cashAccount: change.account,
      status: "", notes: "", included: true };
    return { ...data, bills: [...data.bills, bill] };
  }
  const service = serviceKey(change.name);
  if (change.action === "dismiss") return { ...data, dismissals: [...data.dismissals,
    { name: change.name, service, reason: change.reason, row: 0 }] };
  if (change.action === "restore") return { ...data, dismissals: data.dismissals.filter(d => d.service !== service) };
  if (change.action === "delete") return { ...data, bills: data.bills.filter(b => b.key !== change.key),
    links: data.detected.some(d => serviceKey(d.name) === service) ? data.links : data.links.filter(l => l.service !== service) };
  return { ...data, links: [...data.links.filter(l => l.service !== service || l.id !== change.transactionId), { service, id: change.transactionId, linked: change.action === "link", row: 0 }] };
}

export function SubscriptionPanel({ initial, sample, today }: { today: string; initial: SubscriptionData; sample: boolean }) {
  const motion = useOfficeMotion();
  const { celebrate, approval, clearApproval } = useOfficeReceipt();
  const router = useRouter();
  const [local, setLocal] = useState(initial);
  const data = sample ? local : initial;
  const [saving, setSaving] = useState(false);
  const [refreshing, refresh] = useTransition();
  const [message, setMessage] = useState("");
  const retry = useRef({ body: "", id: "" });
  const confirmed = new Set(data.bills.map(b => serviceKey(b.name)));
  const hidden = new Set([...confirmed, ...data.dismissals.map(d => d.service)]);
  const detected = data.detected.filter(d => !hidden.has(serviceKey(d.name)));

  const save: Save = async change => {
    clearApproval();
    if (change.action === "add" && confirmed.has(serviceKey(change.name))) {
      setMessage("That name is already on the schedule.");
      return false;
    }
    if (sample) {
      setLocal(preview(data, change));
      setMessage("Sample updated for this visit.");
      return true;
    }
    setSaving(true);
    setMessage("");
    const body = JSON.stringify(change);
    if (retry.current.body !== body) retry.current = { body, id: crypto.randomUUID() };
    try {
      const receipt = await saveWorkbookEdit({ type: "subscription.change", payload: change, requestId: retry.current.id });
      celebrate(receipt, retry.current.id, change.action, detected.some(d => serviceKey(d.name) === serviceKey(change.name)));
      retry.current.body = "";
      refresh(() => router.refresh());
      setMessage("Saved to the workbook.");
      return true;
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Save failed. Try again.");
      return false;
    } finally {
      setSaving(false);
    }
  };

  const disabled = !data.prepared || saving || refreshing;
  return <FilingRoom><div className={styles.panel}>
    {!data.prepared && <p>Run <a href="/settings">Prepare edit tabs in Settings</a> to manage subscriptions.</p>}
    {data.checkingUnavailable && <p role="alert">Some checking payments could not be verified. Checking history and suggestions may be incomplete.</p>}
    {sample && <p>Sample changes reset on reload.</p>}
    <p role="status">{saving || refreshing ? "Saving…" : message}{approval}</p>
    <section className="report-panel">
      <h2>Confirmed schedule</h2>
      <p className="report-panel__description">Checking entries feed the cash flow forecast. Card and other entries are tracked separately. Review automatic matches and unlink any unrelated charges.</p>
      <Keeper motion={motion} />
      <ScheduleViews data={data} today={today} motion={motion} />
      <fieldset disabled={disabled}>
        <ScheduleForm cards={data.cards} save={save} revision={data.revision} />
      </fieldset>
      {!data.bills.length && <p className="panel-empty">No confirmed bills or income yet.</p>}
      {data.bills.map(b => <article key={b.key} id={`schedule-${b.key}`}>
        <div className={styles.row}>
          <div><h3>{b.name} <PaydayDelivery bill={b} today={today} motion={motion} /></h3>
            <p>{[b.direction, b.frequency, b.cashAccount, b.card, b.status, !b.included && "Excluded from schedule"].filter(Boolean).join(" · ")}</p>
            {b.notes && <p>{b.notes}</p>}
          </div>
          <div><strong>{b.amount === null ? "Variable" : displayAmount(b.amount)}</strong>
            {b.nextDate && <p>Next {displayDay(b.nextDate)}</p>}</div>
          <button disabled={disabled} onClick={() => {
            if (window.confirm("Delete " + b.name + " from the schedule? Transactions will be kept."))
              void save({ action: "delete", name: b.name, key: b.key, expectedRevision: data.revision });
          }}>Delete</button>
        </div>
        <fieldset disabled={disabled}><History name={b.name} data={data} save={save} today={today}
          cadence={b.direction === "Money out" ? b.frequency : undefined} /></fieldset>
      </article>)}
    </section>
    <section className="report-panel">
      <h2>Detected recurring charges</h2>
      {detected.length ? <RecurringDetective detected={detected} /> : <CaughtUpCat />}
      <fieldset disabled={disabled}>
        {data.prepared && !data.canDismiss && <p>Run <a href="/settings">Prepare edit tabs in Settings</a> to dismiss charges.</p>}
        {!detected.length && <p className="panel-empty">No unconfirmed recurring charges.</p>}
        {detected.map(d => <article key={d.key}>
          <div className={styles.row}>
            <div><h3>{d.name}</h3>
              <p>{[d.frequency, d.status, d.alerts !== null && d.alerts + (d.checking ? " withdrawals" : " card alerts"), d.average !== null && "Average " + displayAmount(d.average),
                d.lastAlert && (d.checking ? "Last paid " : "Latest alert ") + displayDay(d.lastAlert)].filter(Boolean).join(" · ")}</p>
              {d.lastEmail && <p>Email on {displayDay(d.lastEmail)} {d.emailAmount !== null && displayAmount(d.emailAmount)}</p>}
            </div>
            <div>{d.renewalPrice !== null && <strong>{displayAmount(d.renewalPrice)}</strong>}
              {d.nextRenewal && <p>Renewal {displayDay(d.nextRenewal)}</p>}</div>
          </div>
          <ScheduleForm cards={data.cards} service={d} save={save} revision={data.revision} />
          {data.canDismiss && <details>
            <summary>Dismiss charge</summary>
            <p>Choose a reason to hide future suggestions for {d.name}. You can restore them below. Transactions stay unchanged.</p>
            <div className={styles.row}>
              {dismissalReasons.map(reason => <button key={reason} onClick={() => void save({
                action: "dismiss", name: d.name, reason, expectedRevision: data.revision,
              })}>{reason}</button>)}
            </div>
          </details>}
          <History name={d.name} data={data} save={save} today={today} cadence={d.frequency} />
        </article>)}
        {data.dismissals.length > 0 && <details>
          <summary>Dismissed charges ({data.dismissals.length})</summary>
          {data.dismissals.map(d => <article key={d.service} className={styles.row}>
            <div><h3>{d.name}</h3><p>{d.reason}</p></div>
            <button aria-label={"Restore " + d.name} onClick={() => void save({
              action: "restore", name: d.name, expectedRevision: data.revision,
            })}>Restore</button>
          </article>)}
        </details>}
      </fieldset>
    </section>
  </div></FilingRoom>;
}

type Costs = NonNullable<ReturnType<typeof subscriptionCosts>>;

function PriceChange({ change }: { change: Costs["changes"][number] }) {
  return <span>
    {displayDay(change.date)} · {displayAmount(change.previous)} to {displayAmount(change.amount)}
    {change.annual !== null && <> · {displayAmount(Math.abs(change.annual))} {change.delta > 0 ? "more" : "less"} per year if repeated</>}
  </span>;
}

function CostHistory({ costs }: { costs: Costs }) {
  return <div className="grid gap-2 my-2">
    <h4 className="font-bold">Cost history</h4>
    <p>{costs.count} linked {costs.count === 1 ? "charge" : "charges"} totaling {displayAmount(costs.charges)} · Credits {displayAmount(costs.credits)} · Net {displayAmount(costs.net)}</p>
    <p>Includes linked charges and credits through today, including pending credits. {costs.estimates > 0 && <>{costs.estimates} estimated. </>}
      Price changes compare consecutive single-charge dates. Tax, discounts and one-time purchases can change the amount.</p>
    {costs.changes.length > 0 && <details>
      <summary>Price changes ({costs.changes.length})</summary>
      <ul>{costs.changes.map(change => <li key={change.date}><PriceChange change={change} /></li>)}</ul>
    </details>}
    <details>
      <summary>Monthly costs since {costs.months.at(-1)?.month}</summary>
      <ul>{costs.months.map(row => <li key={row.month} className={styles.row}>
        <span>{row.month} · Charges {displayAmount(row.charges)} · Credits {displayAmount(row.credits)}</span>
        <strong>{displayAmount(row.net)} net</strong>
      </li>)}</ul>
    </details>
  </div>;
}

function History({ name, data, save, today, cadence }: {
  name: string; data: SubscriptionData; save: Save; today: string; cadence?: string;
}) {
  const { open, toggle, yarn } = useDrawer();
  const [query, setQuery] = useState("");
  const [limit, setLimit] = useState(10);
  const linked = linkedTransactions(data, name);
  const costs = cadence === undefined ? undefined : subscriptionCosts(linked, today, cadence);
  const ids = new Set(linked.map(t => t.id));
  const match = paymentMatcher(data);
  const schedules = new Set(data.bills.map(b => serviceKey(b.name)));
  const matches = open ? data.transactions.filter(t => !ids.has(t.id) && linkable(t) &&
    !schedules.has(match(t) ?? "") && !data.links.some(l => l.id === t.id && l.linked) &&
    normalize([t.merchant, t.card, t.date, displayAmount(t.amountMinor)].join(" ")).includes(normalize(query))) : [];
  function entry(t: SubscriptionData["transactions"][number]) {
    const included = ids.has(t.id);
    const label = <><TransactionTimestamp date={t.date} timeEt={t.timeEt} /> · {[t.merchant, t.card].filter(Boolean).join(" · ")}</>;
    return <li className={styles.row} key={t.id}>
      {data.revision ? <a href={"/transactions/" + t.key}>{label}</a> : <span>{label}</span>}
      <strong>{displayAmount(t.amountMinor)}</strong>
      <button onClick={() => save({ action: included ? "unlink" : "link", name, transactionId: t.id, expectedRevision: data.revision })}>
        {included ? "Unlink" : "Link"}
      </button>
    </li>;
  }
  return <>
    {costs?.latestChange && <p className="my-2">
      <strong>Possible price {costs.latestChange.delta > 0 ? "increase" : "drop"}</strong> · <PriceChange change={costs.latestChange} />
    </p>}
    <details onToggle={event => toggle(event.currentTarget.open)}>
      <summary className={styles.drawer}>Transactions ({linked.length}){costs?.months.length ? " · " + displayAmount(costs.net) + " net recorded" : ""}{yarn}</summary>
      {open && <>
        {costs === null && <p>Cost history unavailable because totals exceed supported precision.</p>}
        {costs && costs.months.length > 0 && <CostHistory costs={costs} />}
        <FilingCabinet name={name} linked={linked} bills={data.bills} />
        {linked.length ? <ul>{linked.map(entry)}</ul> : <p>No linked transactions yet.</p>}
        <details>
          <summary>Add transaction</summary>
          <input type="search" aria-label="Search transactions" placeholder="Merchant, account, date or amount" value={query}
            onChange={event => { setQuery(event.target.value); setLimit(10); }} />
          {!matches.length && <p>No matching transactions.</p>}
          <ul>{matches.slice(0, limit).map(entry)}</ul>
          {matches.length > limit && <button onClick={() => setLimit(limit + 20)}>Show more</button>}
        </details>
      </>}
    </details>
  </>;
}
