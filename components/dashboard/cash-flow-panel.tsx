import { checkingSummary } from "@/lib/planning/checking-summary";
import { activityGap } from "@/lib/reports/coverage";
import Link from "next/link";
import { displayAmount, displayDay } from "@/lib/format";
import type { CashFlow, ForecastData } from "@/lib/planning/cash-flow";
import { BalanceLine } from "./balance-line";
import styles from "./cash-flow.module.css";

const shortDay = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
const day = (iso: string) => shortDay.format(new Date(iso));
const amount = (value?: number | null) => value == null ? "—" : displayAmount(value);

function Activity({ events, title }: { events: ForecastData["events"]; title: string }) {
  return <>
        {!!events.length && (
          <div className={styles.activity}>
            <h3>{title} ({events.length})</h3>
            <ul tabIndex={events.length > 4 ? 0 : undefined} aria-label={title}>
              {events.map((event, i) => (
                <li key={i}>
                  <time dateTime={event.day}>{day(event.day)}</time>
                  <span>{event.name}<small>{event.status}</small></span>
                  <strong>{event.amount > 0 ? "+" : ""}{amount(event.amount)}</strong>
                </li>
              ))}
            </ul>
          </div>
        )}
  </>;
}

function Actual({ flow, spending }: { flow: CashFlow; spending?: number }) {
  const { incoming, outgoing, events, review } = flow.actual;
  const { breakdown, income, surplus } = checkingSummary(events, spending);
  const gap = activityGap(flow.monthStart.slice(0, 7), events.map(event => event.day));
  return <>
    {gap > 0 && <p className={styles.notice}><strong>Possible partial data.</strong> {gap} consecutive days have no posted checking activity. Compare with your bank statement.</p>}
    <dl className={styles.stats}>
      <div><dt>Money in</dt><dd>{amount(events.length ? incoming : null)}</dd></div>
      <div><dt>Money out</dt><dd>{amount(events.length ? outgoing : null)}</dd></div>
      <div><dt>Net cash flow</dt><dd>{amount(events.length ? incoming - outgoing : null)}</dd></div>
      <div><dt>Net budget surplus</dt><dd>{amount(surplus)}</dd></div>
    </dl>
    <p className={styles.foot}>Net cash flow counts all posted checking movements. Net budget surplus uses recognized income ({amount(income)}) minus unfiltered net budget spending ({amount(spending)}). Missing inputs show a dash.</p>
    <p className={styles.foot}>Income includes labeled paychecks, salary, bonuses and income deposits. Transfers and reimbursements are excluded. Missing alerts can leave gaps.</p>
    {events.length > 0 && <div className={styles.breakdown}>
      <h3>Money out breakdown</h3>
      <dl>
        {breakdown.map(({ label, value }) => <div key={label}><dt>{label}</dt><dd>{amount(value)}</dd></div>)}
        <div><dt>Total money out</dt><dd>{amount(outgoing)}</dd></div>
      </dl>
      <p className={styles.foot}>Card purchases count toward spending when you buy. Card payments count here when they leave checking.</p>
    </div>}
    {review && <p className={styles.notice}>Some checking entries need review. Totals may be incomplete.</p>}
    {events.length ? <Activity events={events} title="Posted activity" /> : <p>No posted checking entries this month.</p>}
  </>;
}

function Forecast({ flow }: { flow: ForecastData }) {
  const { opening, asOf, series, events, low, beforePay, payday, incoming, outgoing } = flow;
  const blocked = flow.needsReview || flow.mismatch;
  const balances = opening !== null && series.length ? [opening, ...series.map(p => p.balance)] : [];
  return (
    <>
      <dl className={styles.stats}>
        <div><dt>Starting balance</dt><dd>{amount(opening)}</dd><small>{asOf ? `As of ${displayDay(asOf)}` : "Date missing"}</small></div>
        <div><dt>Money in</dt><dd>{amount(blocked ? null : incoming)}</dd><small>{incoming ? "Month estimate" : "None recorded"}</small></div>
        <div><dt>Money out</dt><dd>{amount(blocked ? null : outgoing)}</dd><small>{outgoing ? "Month estimate" : "None recorded"}</small></div>
        <div><dt>Low through month-end</dt><dd>{amount(low?.balance)}</dd><small>{low ? day(low.day) : "Unavailable"}</small></div>
      </dl>
      {!flow.reliable && <p className={styles.notice}>Enter a verified balance in Checking Cash Flow B4 and today’s or yesterday’s date in E4 to project balances.</p>}
      {blocked && <p className={styles.notice}>Check {flow.mismatch ? "the workbook forecast against its schedule" : "ambiguous or incomplete checking activity"} before using these projections.</p>}
      {!events.length && !blocked && <p className={styles.notice}>No checking activity recorded this month. Card schedules do not change checking until a payment is recorded.</p>}
      {!payday && <p className={styles.notice}>No paycheck scheduled in this window. Add a Checking “Money in” entry named Paycheck in <Link href="/subscriptions">Subscriptions</Link>.</p>}
      <div className={styles.body}>
        {!!balances.length && (
          <figure className={styles.chart}>
            <figcaption>
              {beforePay && payday
                ? <>Low before {day(payday)} payday <strong>{amount(beforePay.balance)} on {day(beforePay.day)}</strong></>
                : <>Estimated ending balance <strong>{amount(balances.at(-1))}</strong></>}
            </figcaption>
            <BalanceLine totals={balances} baseline={Math.min(...balances)} label="Projected checking balance by day" />
            <div><span>{day(flow.today)}</span><span>Ends at {amount(balances.at(-1))}</span><span>{day(flow.end)}</span></div>
          </figure>
        )}
        <Activity events={events} title="Month estimate" />
      </div>
      <p className={styles.foot}>The estimate combines posted activity with pending entries and remaining Checking plans. The chart starts today. Alerts may miss deposits and withdrawals. Venmo counts only after a bank credit.</p>
    </>
  );
}

export function CashFlowPanel({ flow, spending }: { flow: CashFlow | null; spending?: number }) {
  return (
    <section className={`report-panel ${styles.panel}`} aria-labelledby="cash-flow">
      <div className="report-panel__heading">
        <h2 id="cash-flow">Cash Flow (Actual)</h2>
        <div className={styles.period}>
          <span>Wells Fargo checking</span>
          {flow && <span>{day(flow.monthStart)} – {displayDay(flow.through)}</span>}
        </div>
      </div>
      {flow ? <>
        <Actual flow={flow} spending={spending} />
        {flow.forecast && <>
          <div className="report-panel__heading">
            <h2>Cash Flow (Estimate)</h2>
            <span>{day(flow.monthStart)} – {day(flow.forecast.end)}</span>
          </div>
          <Forecast flow={flow.forecast} />
        </>}
      </> : <p className="panel-empty">Cash flow unavailable. Check access to Checking Cash Flow and Bills &amp; Subscriptions.</p>}
    </section>
  );
}
