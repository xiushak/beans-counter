"use client";

import { useState } from "react";
import { accounts, directions, frequencies, isChoice, suggestedFrequency } from "@/lib/planning/schedule";
import { isCheckingExpense, nextPayment } from "@/lib/planning/checking-subscriptions";
import type { SubscriptionData } from "@/lib/planning/subscriptions";
import type { SubscriptionChange } from "@/lib/workbook/schema";

type Source = SubscriptionData["transactions"][number] & { today: string; frequency?: string };

export function ScheduleForm({ service, source, save, revision, cards }: {
  service?: SubscriptionData["detected"][number];
  source?: Source;
  save: (change: SubscriptionChange) => Promise<boolean>;
  revision: string;
  cards: string[];
}) {
  const defaultAccount = service?.checking || (source && isCheckingExpense(source)) ? "Checking"
    : source ? source.type === "Manual" || source.card === "Venmo" ? "Other" : "Card" : "";
  const defaultFrequency = service ? suggestedFrequency(service.frequency) : suggestedFrequency(source?.frequency) || "Monthly";
  const [account, setAccount] = useState(defaultAccount);
  const [nextDate, setNextDate] = useState(() => source
    ? nextPayment(source.date, defaultFrequency, source.today) : service?.nextRenewal ?? "");
  const amount = source?.amountMinor ?? service?.renewalPrice ?? service?.average ?? service?.emailAmount;
  const form = <form onSubmit={async event => {
    event.preventDefault();
    const element = event.currentTarget;
    const fields = new FormData(element);
    const field = (key: string) => String(fields.get(key) ?? "").trim();
    const direction = source ? "Money out" : field("direction");
    const frequency = field("frequency");
    if (!isChoice(directions, direction) || !isChoice(frequencies, frequency) || !isChoice(accounts, account)) return;
    if (await save({ action: "add", expectedRevision: revision, name: field("name"), direction,
      amount: Math.round(Number(field("amount")) * 100), frequency, nextDate: field("date"), account,
      card: account === "Card" ? field("card") : "", ...(source && { transactionId: source.id }) })) {
      setAccount(defaultAccount);
      element.reset();
      setNextDate(service?.nextRenewal ?? "");
      if (!source) element.closest("details")?.removeAttribute("open");
    }
  }}>
    <label>Name<input required pattern=".*\S.*" name="name" maxLength={300} defaultValue={source?.merchant ?? service?.name} readOnly={!!service} /></label>
    {!source && <label>Direction<select required name="direction">{directions.map(d => <option key={d}>{d}</option>)}</select></label>}
    <label>Estimate (USD)<input required name="amount" type="number" min="0.01" max="10000000000" step="0.01"
      defaultValue={amount ? Math.abs(amount) / 100 : ""} /></label>
    <label>Frequency<select required name="frequency" defaultValue={defaultFrequency} onChange={event => {
      if (source) setNextDate(nextPayment(source.date, event.target.value, source.today));
    }}>
      <option value="">Choose frequency</option>
      {frequencies.map(f => <option key={f}>{f}</option>)}
    </select></label>
    <label>Next date<input required type="date" min="1900-01-01" name="date" value={nextDate} onChange={event => setNextDate(event.target.value)} /></label>
    <label>Account<select required name="account" value={account} onChange={event => setAccount(event.target.value)}>
      <option value="">Choose account</option>
      {accounts.map(a => <option key={a}>{a}</option>)}
    </select></label>
    {account === "Card" && <label>Card<select required name="card" defaultValue={source && cards.includes(source.card) ? source.card : ""}>
      <option value="">{cards.length ? "Choose card" : "Add a card in Category Settings"}</option>
      {cards.map(card => <option key={card}>{card}</option>)}
    </select></label>}
    <button>{source ? "Create and link payment" : service ? "Confirm" : "Add to schedule"}</button>
  </form>;
  if (source) return form;
  return <details>
    <summary>{service ? "Confirm recurring charge" : "Add subscription, bill or paycheck"}</summary>
    {form}
  </details>;
}
