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

function Actual({ flow, breakdown }: { flow: CashFlow; breakdown: ReturnType<typeof checkingSummary>["breakdown"] }) {
  const { incoming, outgoing, events, review } = flow.actual;
  const gap = activityGap(flow.monthStart.slice(0, 7), events.map(event => event.day));
  return <>
    {gap > 0 && <p className={styles.notice}><strong>Possible partial data.</strong> {gap} consecutive days have no posted checking activity. Compare with your bank statement.</p>}
    {events.length > 0 && <p>Posted deposits {amount(incoming)} · Withdrawals {amount(outgoing)} · Balance change {amount(incoming - outgoing)}</p>}
    {events.length > 0 && <details className={styles.breakdown}>
      <summary>Withdrawal breakdown · {amount(outgoing)}</summary>
      <dl>
        {breakdown.map(({ label, value }) => <div key={label}><dt>{label}</dt><dd>{amount(value)}</dd></div>)}
        <div><dt>Total withdrawals</dt><dd>{amount(outgoing)}</dd></div>
      </dl>
      <p className={styles.foot}>Card purchases count toward spending when you buy. Card payments count here when they leave checking.</p>
    </details>}
    {review && <p className={styles.notice}>Some checking entries need review. Totals may be incomplete.</p>}
    {events.length ? <details><summary>Posted activity ({events.length})</summary><Activity events={events} title="Transactions" /></details> : <p>No posted checking entries this month.</p>}
  </>;
}

function Forecast({ flow }: { flow: ForecastData }) {
  const { opening, asOf, calculated, ledger, series, events, low, beforePay, payday } = flow;
  const blocked = flow.needsReview || flow.mismatch;
  const upcoming = events.filter(event => event.status !== "Posted" && event.day >= flow.today);
  const bills = upcoming.filter(event => event.amount < 0);
  const due = bills.reduce((total, event) => total - event.amount, 0);
  const { paycheck, nextIncome, unmatchedIncome } = flow;
  const balances = calculated !== null && series.length ? [calculated, ...series.map(p => p.balance)] : [];
  return (
    <>
      <div className={styles.stats}>
        <details className={styles.balance}>
          <summary>
            <span>Calculated balance</span>
            <strong>{amount(calculated)}</strong>
            <small>View calculation ({ledger.length})</small>
            <span className={styles.tooltip}>Recorded {amount(opening)} {asOf && <>on {displayDay(asOf)}</>}</span>
          </summary>
          <p>Recorded balance {amount(opening)} {asOf && <>on {displayDay(asOf)}</>}</p>
          {calculated !== null && <>
            <p className={styles.foot}>Includes posted transactions after that date through {displayDay(flow.today)}. Missing alerts can affect the estimate.</p>
            {ledger.length ? <div className={styles.ledger} tabIndex={0}>
              <table>
                <caption>Checking balance calculation</caption>
                <thead><tr><th>Transaction</th><th>Change</th><th>Balance</th></tr></thead>
                <tbody>{ledger.map((row, index) => <tr key={index}>
                  <td>{row.name}<small>{displayDay(row.day)}</small></td>
                  <td>{row.amount > 0 && "+"}{amount(row.amount)}</td><td>{amount(row.balance)}</td>
                </tr>)}</tbody>
              </table>
            </div> : <p>No later posted transactions.</p>}
          </>}
        </details>
        <dl className={styles.remaining}>
        <div><dt>Upcoming bills</dt><dd>{amount(blocked ? null : due)}</dd><small>All planned withdrawals</small></div>
        <div><dt>Next paycheck</dt><dd>{amount(paycheck?.amount)}</dd><small>{payday ? displayDay(payday) : "None scheduled"}</small></div>
        <div><dt>Low through month-end</dt><dd>{amount(low?.balance)}</dd><small>{low ? day(low.day) : "Unavailable"}</small></div>
        </dl>
      </div>
      {!flow.reliable && <p className={styles.notice}>Enter a verified balance in Checking Cash Flow B4 and its closing date in E4 to project balances.</p>}
      {blocked && <p className={styles.notice}>Check {flow.mismatch ? "the workbook forecast against its schedule" : "ambiguous or incomplete checking activity"} before using these projections.</p>}
      {!events.length && !blocked && <p className={styles.notice}>No checking activity recorded this month. Card schedules do not change checking until a payment is recorded.</p>}
      {!payday && <p className={styles.notice}>No upcoming paycheck scheduled. Add a Checking “Money in” entry named Paycheck in <Link href="/subscriptions">Subscriptions</Link>.</p>}
      {unmatchedIncome.length > 0 && <p className={styles.notice}>No matching deposit found for {unmatchedIncome.map(row => `${row.name} (${day(row.day)})`).join(", ")}. These estimates are excluded from income.</p>}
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
        <Activity events={upcoming} title="Upcoming activity" />
      </div>
      <Activity events={nextIncome} title="Next scheduled deposits after month-end" />
      <p className={styles.foot}>Estimates run through month-end. Missing alerts can change the projection.</p>
    </>
  );
}

export function MonthlySummary({ flow, spending, filtered }: { flow: CashFlow | null; spending?: number; filtered: boolean }) {
  const { income, surplus } = checkingSummary(flow?.actual.events ?? [], spending);
  return <>
    <section className={`report-panel ${styles.panel}`} aria-labelledby="monthly-flow">
      <div className="report-panel__heading">
        <h2 id="monthly-flow">Monthly Summary</h2>
        {flow && <span>{day(flow.monthStart)} – {displayDay(flow.through)}</span>}
      </div>
      <dl className={styles.stats}>
        <div><dt>Income</dt><dd>{amount(income)}</dd><small>Posted income</small></div>
        <div><dt>Spending</dt><dd>{amount(spending)}</dd><small>After adjustments</small></div>
        <div><dt>Savings</dt><dd>{amount(surplus)}</dd><small>Income minus spending</small></div>
        <div><dt>Savings rate</dt><dd>{income && surplus !== null ? (100 * surplus / income).toFixed(1) + "%" : "—"}</dd><small>Share of income</small></div>
      </dl>
      {income === null && <p className={styles.notice}>No recognized income recorded. Savings are unavailable.</p>}
      {filtered && <p className={styles.notice}>Filters apply to spending only. Savings compare all income with filtered spending.</p>}
    </section>
  </>;
}

export function CheckingAccount({ flow }: { flow: CashFlow | null }) {
  const { breakdown } = checkingSummary(flow?.actual.events ?? []);
  return <>
    <section className={`report-panel ${styles.panel}`} aria-labelledby="cash-flow">
      <div className="report-panel__heading">
        <h2 id="cash-flow">Checking Account</h2>
        <div className={styles.period}>
          <span>Wells Fargo checking</span>
          {flow && <span>{day(flow.monthStart)} – {displayDay(flow.through)}</span>}
        </div>
      </div>
      {flow ? <>
        {flow.forecast && <Forecast flow={flow.forecast} />}
        <Actual flow={flow} breakdown={breakdown} />
      </> : <p className="panel-empty">Cash flow unavailable. Check access to Checking Cash Flow and Bills &amp; Subscriptions.</p>}
    </section>
  </>;
}
