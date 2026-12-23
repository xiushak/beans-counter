"use client";

import { useMemo, useState } from "react";
import { displayDay } from "@/lib/format";
import { linkedTransactions } from "@/lib/planning/matching";
import type { SubscriptionData } from "@/lib/planning/subscriptions";
import { suggestedFrequency } from "@/lib/planning/schedule";
import { BeansproutLine } from "../../beansprout-line";
import { scheduleScene } from "../office-scenes";
import { BattingPaw, Conveyor, Plant } from "./artwork";
import { daysBetween, entriesFor, estimate, growthNotes, plantGrowth, type View } from "./model";
import styles from "./views.module.css";

export { PaydayDelivery } from "./artwork";

const views = [
  { id: "line", title: "Renewal clothesline", description: "Next scheduled expenses across all accounts. Amounts are estimates.", empty: "No upcoming expense dates." },
  { id: "garden", title: "Subscription garden", description: "Recurring expenses. Plant size reflects the span of linked charges. A stone pot means too little history. Annual plans flower.", empty: "No recurring expenses with a known cadence." },
  { id: "belt", title: "Money conveyor", description: "Select a destination to preview scheduled income and expenses. Beans are decorative. No money moves.", empty: "No upcoming dates for income or expenses." },
] as const;

type Props = { data: SubscriptionData; today: string; motion: boolean };

export function ScheduleViews({ data, today, motion }: Props) {
  const [view, setView] = useState<View>("line");
  const [selection, select] = useState<{ key: number; run: number }>();
  const current = views.find(v => v.id === view)!;
  const entries = useMemo(() => entriesFor(data.bills, view, today), [data.bills, view, today]);
  const active = entries.find(bill => bill.key === selection?.key) ?? entries[0];
  const growth = useMemo(() => {
    if (view !== "garden") return null;
    return new Map(entries.map(b => [b.key, plantGrowth(linkedTransactions(data, b.name), today)] as const));
  }, [entries, data, today, view]);

  return <div className={styles.workspace} data-motion={motion}>
    <div role="group" aria-label="Schedule views" className={styles.modes}>
      {views.map(({ id, title }) => <button type="button" key={id} aria-pressed={id === view}
        onClick={() => { setView(id); select(undefined); }}>{title}</button>)}
    </div>
    <p>{current.description}</p>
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
          <strong>{estimate(bill)}</strong>
        </button>)}
      </div>
      <div className={styles.detail} aria-live="polite">
        {view === "belt" && <Conveyor key={selection?.run} incoming={active.direction === "Money in"} />}
        <div>
          <a href={`#schedule-${active.key}`}>{active.name}</a>
          {" · "}{[active.frequency, active.cashAccount, active.card].filter(Boolean).join(" · ")}
          {growth && <p>{growthNotes[growth.get(active.key) ?? "unknown"]}</p>}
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
