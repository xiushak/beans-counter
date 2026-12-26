import Link from "next/link";
import { displayAmount, displayDay } from "@/lib/format";
import type { CashFlow } from "@/lib/planning/cash-flow";
import { BalanceLine } from "./balance-line";
import styles from "./cash-flow.module.css";

const shortDay = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
const day = (iso: string) => shortDay.format(new Date(iso));
const amount = (value?: number | null) => value == null ? "—" : displayAmount(value);

function Forecast({ flow }: { flow: CashFlow }) {
  const { opening, asOf, series, events, low, beforePay, payday, incoming, outgoing } = flow;
  const blocked = flow.needsReview || flow.mismatch;
  const balances = opening !== null && series.length ? [opening, ...series.map(p => p.balance)] : [];
  return (
    <>
      <dl className={styles.stats}>
        <div><dt>Starting balance</dt><dd>{amount(opening)}</dd><small>{asOf ? `As of ${displayDay(asOf)}` : "Date missing"}</small></div>
        <div><dt>Money in</dt><dd>{amount(blocked || !incoming ? null : incoming)}</dd><small>{incoming ? "Includes estimates" : "None recorded"}</small></div>
        <div><dt>Money out</dt><dd>{amount(blocked || !outgoing ? null : outgoing)}</dd><small>{outgoing ? "Includes estimates" : "None recorded"}</small></div>
        <div><dt>30-day low</dt><dd>{amount(low?.balance)}</dd><small>{low ? day(low.day) : "Unavailable"}</small></div>
      </dl>
      {!flow.reliable && <p className={styles.notice}>Enter a verified balance in Checking Cash Flow B4 and today’s or yesterday’s date in E4 to project balances.</p>}
      {blocked && <p className={styles.notice}>Check {flow.mismatch ? "the workbook forecast against its schedule" : "ambiguous or incomplete checking activity"} before using these projections.</p>}
      {!events.length && !blocked && <p className={styles.notice}>No checking activity recorded for the next 30 days. Card schedules do not change checking until a payment is recorded.</p>}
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
        {!!events.length && (
          <div className={styles.activity}>
            <h3>Checking activity ({events.length})</h3>
            <ul tabIndex={events.length > 4 ? 0 : undefined} aria-label="Checking activity">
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
      </div>
      <p className={styles.foot}>Estimates use included Checking schedules and one-offs. Alerts may miss deposits and withdrawals. Venmo counts only after a bank credit.</p>
    </>
  );
}

export function CashFlowPanel({ flow }: { flow: CashFlow | null }) {
  return (
    <section className={`report-panel ${styles.panel}`} aria-labelledby="cash-flow">
      <div className="report-panel__heading">
        <h2 id="cash-flow">Cash Flow</h2>
        <div className={styles.period}>
          <span>Wells Fargo checking</span>
          {flow && <span>{day(flow.today)} – {day(flow.end)} · 30 days</span>}
        </div>
      </div>
      {flow ? <Forecast flow={flow} /> : <p className="panel-empty">Forecast unavailable. Check access to Checking Cash Flow and Bills &amp; Subscriptions.</p>}
    </section>
  );
}
