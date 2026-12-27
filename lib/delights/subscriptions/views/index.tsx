"use client";

import { useMemo, useState } from "react";
import { displayAmount, displayDay } from "@/lib/format";
import { linkedTransactions } from "@/lib/planning/matching";
import type { SubscriptionData } from "@/lib/planning/subscriptions";
import { suggestedFrequency } from "@/lib/planning/schedule";
import { BeansproutLine } from "../../beansprout-line";
import { scheduleScene } from "../office-scenes";
import { BattingPaw, Conveyor, Plant } from "./artwork";
import { destination, scheduleTotal, yearlyCost, daysBetween, entriesFor, estimate, growthNotes, plantGrowth, type View } from "./model";
import styles from "./views.module.css";

export { PaydayDelivery } from "./artwork";

const views = [
  { id: "line", title: "Renewal clothesline", description: "Each bill’s next renewal, soonest first. Choose a window to see what’s due.", empty: "No upcoming expense dates." },
  { id: "garden", title: "Subscription garden", description: "Largest annual costs first. Plant size reflects linked charge history. Flowers mark annual plans.", empty: "No recurring expenses with a known cadence." },
  { id: "belt", title: "Money conveyor", description: "Choose an item to see the net change on that account through its date. Only the next occurrence of each plan is included.", empty: "No upcoming dates for income or expenses." },
] as const;

type Props = { data: SubscriptionData; today: string; motion: boolean };

export function ScheduleViews({ data, today, motion }: Props) {
  const [view, setView] = useState<View>("line");
  const [selection, select] = useState<{ key: number; run: number }>();
  const [windowDays, setWindowDays] = useState(7);
  const current = views.find(v => v.id === view)!;
  const entries = useMemo(() => {
    const rows = entriesFor(data.bills, view, today, data.posted);
    return view === "garden" ? rows.sort((a, b) => (yearlyCost(b) ?? -1) - (yearlyCost(a) ?? -1)) : rows;
  }, [data.bills, data.posted, view, today]);
  const active = entries.find(bill => bill.key === selection?.key) ?? entries[0];
  const growth = useMemo(() => {
    if (view !== "garden") return null;
    return new Map(entries.map(b => [b.key, plantGrowth(linkedTransactions(data, b.name), today)] as const));
  }, [entries, data, today, view]);

  const due = entries.filter(b => b.nextDate && daysBetween(today, b.nextDate) < windowDays);
  const account = active ? entries.filter(b => destination(b) === destination(active) && b.nextDate! <= active.nextDate!) : [];
  const stale = data.bills.filter(b => b.included && b.direction === "Money out" && b.nextDate && b.nextDate < today);
  return <div className={styles.workspace} data-motion={motion}>
    <div role="group" aria-label="Schedule views" className={styles.modes}>
      {views.map(({ id, title }) => <button type="button" key={id} aria-pressed={id === view}
        onClick={() => { setView(id); select(undefined); }}>{title}</button>)}
    </div>
    <p>{current.description}</p>
    {view === "belt" && data.reconciliationUnavailable && <p>Checking activity is incomplete. Some scheduled items may already have posted.</p>}
    {view === "line" && <>
      <div className={styles.modes}>
        {[7, 14, 30].map(n => <button key={n} type="button" aria-pressed={n === windowDays}
          onClick={() => setWindowDays(n)}>{n} days</button>)}
        <strong>{due.length} due · {scheduleTotal(due, b => b.amount)}</strong>
      </div>
      {!!stale.length && <p>Past schedule dates to check{" "}
        {stale.map(b => <a key={b.key} href={`#schedule-${b.key}`}>{b.name} · </a>)}</p>}
    </>}
    {view === "garden" && !!active && <strong>Estimated per year · {scheduleTotal(entries, yearlyCost)}</strong>}
    {view === "belt" && active && <strong>{destination(active)} through {displayDay(active.nextDate!)} ·{" "}
      {scheduleTotal(account, b => b.amount === null ? null : b.direction === "Money in" ? b.amount : -b.amount)}</strong>}
    {!active ? <p>{current.empty} {view === "line" && <em><BeansproutLine scene="noRenewals" /></em>}</p> : <>
      <div className={styles.rail} data-view={view} key={view} role="group" aria-label={current.title}>
        {entries.map(bill => <button type="button" key={bill.key} aria-pressed={active === bill}
          className={styles.ticket} data-income={bill.direction === "Money in"}
          onClick={() => select(last => ({ key: bill.key, run: (last?.run ?? 0) + 1 }))}>
          {view === "line" && <BattingPaw />}
          {growth && <Plant growth={growth.get(bill.key) ?? "unknown"} annual={suggestedFrequency(bill.frequency) === "Yearly"} />}
          {view === "belt" && <span className={styles.direction}>{bill.direction}</span>}
          <span className={styles.name}>{bill.name}</span>
          <span>{bill.nextDate ? displayDay(bill.nextDate) : "No date"}</span>
          <strong>{view === "garden" && yearlyCost(bill) !== null ? displayAmount(yearlyCost(bill)!) + "/yr" : estimate(bill)}</strong>
          {view === "line" && <span>{daysBetween(today, bill.nextDate!) === 0 ? "Today" : `In ${daysBetween(today, bill.nextDate!)} days`}</span>}
          {view === "belt" && <span>{destination(bill)}</span>}
        </button>)}
      </div>
      <div className={styles.detail} aria-live="polite">
        {view === "belt" && <Conveyor key={selection?.run} incoming={active.direction === "Money in"} />}
        <div>
          <a href={`#schedule-${active.key}`}>{active.name}</a>
          {" · "}{[active.frequency, active.cashAccount, active.card].filter(Boolean).join(" · ")}
          {view === "line" && <p>Due that day · {scheduleTotal(entries.filter(b => b.nextDate === active.nextDate), b => b.amount)}</p>}
          {view === "belt" && <p>In {scheduleTotal(account.filter(b => b.direction === "Money in"), b => b.amount)}
            {" · "}Out {scheduleTotal(account.filter(b => b.direction === "Money out"), b => b.amount)}</p>}
          {growth && <p>{estimate(active)} per renewal · {growthNotes[growth.get(active.key) ?? "unknown"]}</p>}
          <em aria-hidden="true"><BeansproutLine key={active.key} scene={scheduleScene(active, {
            daysAway: active.nextDate ? daysBetween(today, active.nextDate) : null,
            sameDayCount: entries.filter(b => b.direction === "Money out" && b.nextDate === active.nextDate).length,
            longStanding: growth?.get(active.key) === "mature",
          })} /></em>
        </div>
      </div>
    </>}
  </div>;
}
