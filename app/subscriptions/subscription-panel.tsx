"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { displayAmount, displayDay } from "@/lib/format";
import type { SubscriptionData } from "@/lib/planning/subscriptions";
import type { SubscriptionChange } from "@/lib/workbook/schema";
import { saveWorkbookEdit } from "@/lib/workbook/save";
import { linkedTransactions, normalize } from "@/lib/planning/matching";
import styles from "./subscriptions.module.css";

type Service = SubscriptionData["detected"][number];
type Save = (change: SubscriptionChange) => Promise<boolean>;


function preview(data: SubscriptionData, change: SubscriptionChange): SubscriptionData {
  if (change.action === "add") {
    const bill = { ...change, key: Math.max(-1, ...data.bills.map(b => b.key)) + 1, cashAccount: change.account,
      card: "", status: "", notes: "", included: true, nextDate: change.nextDate || null };
    return { ...data, bills: [...data.bills, bill] };
  }
  const service = normalize(change.name);
  if (change.action === "delete") return { ...data, bills: data.bills.filter(b => b.key !== change.key),
    links: data.detected.some(d => normalize(d.name) === service) ? data.links : data.links.filter(l => l.service !== service) };
  return { ...data, links: [...data.links, { service, id: change.transactionId, linked: change.action === "link", row: 0 }] };
}

export function SubscriptionPanel({ initial, sample }: { initial: SubscriptionData; sample: boolean }) {
  const router = useRouter();
  const [local, setLocal] = useState(initial);
  const data = sample ? local : initial;
  const [saving, setSaving] = useState(false);
  const [refreshing, refresh] = useTransition();
  const [message, setMessage] = useState("");
  const retry = useRef({ body: "", id: "" });
  const confirmed = new Set(data.bills.map(b => normalize(b.name)));
  const detected = data.detected.filter(d => !confirmed.has(normalize(d.name)));

  const save: Save = async change => {
    if (change.action === "add" && confirmed.has(normalize(change.name))) {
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
      await saveWorkbookEdit({ type: "subscription.change", payload: change, requestId: retry.current.id });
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

  return <fieldset className={styles.panel} disabled={!data.prepared || saving || refreshing}>
    {!data.prepared && <p>Run <a href="/settings">Prepare edit tabs in Settings</a> to manage subscriptions.</p>}
    {sample && <p>Sample changes reset on reload.</p>}
    <p role="status">{saving || refreshing ? "Saving…" : message}</p>
    <section className="report-panel">
      <h2>Confirmed schedule</h2>
      <p className="report-panel__description">Amounts are optional estimates. Transactions match by exact merchant name even when amounts vary.</p>
      <ScheduleForm save={save} revision={data.revision} />
      {!data.bills.length && <p className="panel-empty">No confirmed bills or income yet.</p>}
      {data.bills.map(b => <article key={b.key}>
        <div className={styles.row}>
          <div><h3>{b.name}</h3>
            <p>{[b.direction, b.frequency, b.cashAccount, b.card, b.status, !b.included && "Excluded from schedule"].filter(Boolean).join(" · ")}</p>
            {b.notes && <p>{b.notes}</p>}
          </div>
          <div><strong>{b.amount === null ? "Variable" : displayAmount(b.amount)}</strong>
            {b.nextDate && <p>Next {displayDay(b.nextDate)}</p>}</div>
          <button onClick={() => {
            if (window.confirm("Delete " + b.name + " from the schedule? Transactions will be kept."))
              void save({ action: "delete", name: b.name, key: b.key, expectedRevision: data.revision });
          }}>Delete</button>
        </div>
        <History name={b.name} data={data} save={save} />
      </article>)}
    </section>
    <section className="report-panel">
      <h2>Detected recurring charges</h2>
      {!detected.length && <p className="panel-empty">No unconfirmed recurring charges.</p>}
      {detected.map(d => <article key={d.key}>
        <div className={styles.row}>
          <div><h3>{d.name}</h3>
            <p>{[d.frequency, d.status, d.alerts !== null && d.alerts + " card alerts", d.average !== null && "Average " + displayAmount(d.average),
              d.lastAlert && "Latest alert " + displayDay(d.lastAlert)].filter(Boolean).join(" · ")}</p>
            {d.lastEmail && <p>Email on {displayDay(d.lastEmail)} {d.emailAmount !== null && displayAmount(d.emailAmount)}</p>}
          </div>
          <div>{d.renewalPrice !== null && <strong>{displayAmount(d.renewalPrice)}</strong>}
            {d.nextRenewal && <p>Renewal {displayDay(d.nextRenewal)}</p>}</div>
        </div>
        <ScheduleForm service={d} save={save} revision={data.revision} />
        <History name={d.name} data={data} save={save} />
      </article>)}
    </section>
  </fieldset>;
}

function ScheduleForm({ service, save, revision }: { service?: Service; save: Save; revision: string }) {
  const amount = service?.renewalPrice ?? service?.average ?? service?.emailAmount;
  return <details>
    <summary>{service ? "Confirm recurring charge" : "Add subscription, bill or paycheck"}</summary>
    <form onSubmit={async event => {
      event.preventDefault();
      const form = event.currentTarget;
      const fields = new FormData(form);
      const field = (key: string) => String(fields.get(key)).trim();
      if (await save({ action: "add", expectedRevision: revision, name: field("name"),
        direction: field("direction") === "Inflow" ? "Inflow" : "Outflow",
        amount: field("amount") ? Math.round(Number(field("amount")) * 100) : null,
        frequency: field("frequency"), nextDate: field("date"), account: field("account") })) {
        form.reset();
        form.closest("details")?.removeAttribute("open");
      }
    }}>
      <label>Name<input required pattern=".*\S.*" name="name" maxLength={300} defaultValue={service?.name} readOnly={!!service} /></label>
      <label>Direction<select name="direction"><option>Outflow</option><option>Inflow</option></select></label>
      <label>Estimate (USD)<input name="amount" type="number" min="0" step="0.01" placeholder="Variable"
        defaultValue={amount == null ? "" : Math.abs(amount) / 100} /></label>
      <label>Frequency<input required name="frequency" maxLength={100} defaultValue={service?.frequency || "Monthly"} /></label>
      <label>Next date<input type="date" min="1900-01-01" name="date" defaultValue={service?.nextRenewal ?? ""} /></label>
      <label>Cash account<input name="account" maxLength={250} placeholder="Optional" /></label>
      <button>{service ? "Confirm" : "Add to schedule"}</button>
    </form>
  </details>;
}

function History({ name, data, save }: { name: string; data: SubscriptionData; save: Save }) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [limit, setLimit] = useState(10);
  const linked = linkedTransactions(data, name);
  const ids = new Set(linked.map(t => t.id));
  const matches = open ? data.transactions.filter(t => !ids.has(t.id) &&
    normalize([t.merchant, t.card, t.date, displayAmount(t.amountMinor)].join(" ")).includes(normalize(query))) : [];
  function entry(t: SubscriptionData["transactions"][number]) {
    const included = ids.has(t.id);
    const label = [displayDay(t.date), t.timeEt, t.merchant, t.card].filter(Boolean).join(" · ");
    return <li className={styles.row} key={t.id}>
      {data.revision ? <a href={"/transactions/" + t.key}>{label}</a> : <span>{label}</span>}
      <strong>{displayAmount(t.amountMinor)}</strong>
      <button onClick={() => save({ action: included ? "unlink" : "link", name, transactionId: t.id, expectedRevision: data.revision })}>
        {included ? "Unlink" : "Link"}
      </button>
    </li>;
  }
  return <details onToggle={event => setOpen(event.currentTarget.open)}>
    <summary>Transactions ({linked.length})</summary>
    {open && <>
      {linked.length ? <ul>{linked.map(entry)}</ul> : <p>No linked transactions yet.</p>}
      <details>
        <summary>Add transaction</summary>
        <input type="search" aria-label="Search transactions" placeholder="Merchant, card, date or amount" value={query}
          onChange={event => { setQuery(event.target.value); setLimit(10); }} />
        {!matches.length && <p>No matching transactions.</p>}
        <ul>{matches.slice(0, limit).map(entry)}</ul>
        {matches.length > limit && <button onClick={() => setLimit(limit + 20)}>Show more</button>}
      </details>
    </>}
  </details>;
}
