import { checkingSummary } from "@/lib/planning/checking-summary";
import { activityGap } from "@/lib/reports/coverage";
import Link from "next/link";
import { displayAmount, displayDay } from "@/lib/format";
import type { CashFlow, ForecastData } from "@/lib/planning/cash-flow";
import { Trend } from "./trend";
import { CheckingTools } from "./checking-tools";
import { isIncome } from "@/lib/planning/checking-summary";
import { cardReserves } from "@/lib/planning/card-forecast";
import { SpendingChanges } from "./spending-changes";
import type { MonthComparison, ReportContribution } from "@/lib/reports/types";
import styles from "./cash-flow.module.css";

const shortDay = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
const day = (iso: string) => shortDay.format(new Date(iso));
const amount = (value?: number | null) => value == null ? "—" : displayAmount(value);

function Activity({ events, title }: { events: readonly { name: string; amount: number; day: string; status: string }[]; title: string }) {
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

function Forecast({ flow, charges, sample }: { flow: ForecastData; charges: ReportContribution[]; sample: boolean }) {
  const { opening, asOf, calculated, ledger, series, events, beforePay, payday } = flow;
  const blocked = flow.needsReview || flow.mismatch;
  const planned = events.filter(event => event.status !== "Posted" && event.day >= flow.today);
  const reserves = cardReserves(charges, flow.paymentHistory, planned, flow.today, flow.end);
  const upcoming = [...planned, ...reserves].sort((a, b) => a.day.localeCompare(b.day));
  const projected = series.map(point => ({
    ...point, balance: point.balance + reserves.reduce((sum, item) => sum + (item.day <= point.day ? item.amount : 0), 0),
  }));
  const points = calculated !== null && projected.length ? [{ day: flow.today, balance: calculated }, ...projected] : [];
  const minimum = (rows: typeof points) => rows.reduce<(typeof points)[number] | null>((best, row) =>
    !best || row.balance < best.balance ? row : best, null);
  const low = minimum(points);
  const prePay = beforePay && payday ? minimum(points.filter((row, i) => !i || row.day < payday)) : null;
  const old = !!asOf && Date.parse(flow.today) - Date.parse(asOf) > 30 * 86400000;
  const incomplete = blocked || old || !!flow.missingBills.length || !!flow.unmatchedIncome.length;
  const confidence = !flow.reliable ? "Missing balance" : incomplete ? "Needs review" :
    asOf === flow.today ? "Recorded today" : "Calculated from posted entries";
  const bills = upcoming.filter(event => event.amount < 0);
  const due = bills.reduce((total, event) => total - event.amount, 0);
  const { paycheck, nextIncome, unmatchedIncome } = flow;
  const balances = points.map(p => p.balance);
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
        <div><dt>30-day low</dt><dd>{amount(low?.balance)}</dd><small>{low ? day(low.day) : "Unavailable"}</small></div>
        </dl>
      </div>
      <p className={styles.foot}>{confidence} · {ledger.length} postings since {asOf ? displayDay(asOf) : "unknown date"}</p>
      {old && <p>Last balance check was over 30 days ago. Reconcile to check for missed activity.</p>}
      {flow.conflict && <p role="alert">Conflicting bank references. Resolve the duplicate entries before using the balance.</p>}
      <CheckingTools key={String(asOf) + opening} today={flow.today} opening={opening} asOf={asOf} calculated={calculated}
        minimum={incomplete ? null : low?.balance ?? null} sample={sample} ledger={ledger.map(({ day, balance }) => ({ day, balance }))} />
      {flow.stalePending.length > 0 && <Activity events={flow.stalePending} title="Pending deposits needing confirmation" />}
      {flow.missingBills.length > 0 && <Activity events={flow.missingBills} title="Past bills without matching withdrawals" />}
      {flow.matches.length > 0 && <details>
        <summary>Matched schedule entries ({flow.matches.length})</summary>
        {flow.matches.map(({ plan, actual }, i) => <p key={i}>{day(plan.day)} {plan.name} {amount(plan.amount)} → {day(actual.day)} {actual.name} {amount(actual.amount)} ({actual.status})</p>)}
      </details>}
      {!flow.reliable && <p className={styles.notice}>Enter a verified balance in Checking Cash Flow B4 and its closing date in E4 to project balances.</p>}
      {blocked && <p className={styles.notice}>Check {flow.mismatch ? "the workbook forecast against its schedule" : "ambiguous or incomplete checking activity"} before using these projections.</p>}
      {!events.length && !blocked && <p className={styles.notice}>No checking activity recorded this month. Card schedules do not change checking until a payment is recorded.</p>}
      {!payday && <p className={styles.notice}>No upcoming paycheck scheduled. Add a Checking “Money in” entry named Paycheck in <Link href="/subscriptions">Subscriptions</Link>.</p>}
      {unmatchedIncome.length > 0 && <p className={styles.notice}>No matching deposit found for {unmatchedIncome.map(row => `${row.name} (${day(row.day)})`).join(", ")}. These estimates are excluded from income.</p>}
      <div className={styles.body}>
        {!!balances.length && (
          <figure className={styles.chart}>
            <figcaption>
              {prePay && payday
                ? <>Low before {day(payday)} payday <strong>{amount(prePay.balance)} on {day(prePay.day)}</strong></>
                : <>Estimated ending balance <strong>{amount(balances.at(-1))}</strong></>}
            </figcaption>
            <Trend totals={balances} start={flow.today} events={upcoming}
              baseline={Math.min(0, ...balances)} label="Projected checking balance by day" />
            <div><span>{day(flow.today)}</span><span>Ends at {amount(balances.at(-1))}</span><span>{day(flow.end)}</span></div>
          </figure>
        )}
        <Activity events={upcoming} title="Upcoming activity" />
      </div>
      {reserves.length > 0 && <p>Possible card payments use recorded gross charges since the last payment and assume a monthly payment date. Actual statement balances and dates can differ.</p>}
      <Activity events={nextIncome} title="Later scheduled deposits" />
      <p className={styles.foot}>30-day estimates include scheduled checking activity. Missing alerts can change the projection.</p>
    </>
  );
}

export function MonthlySummary({ flow, spending, filtered, previous, comparison }: {
  flow: CashFlow | null; spending?: number; filtered: boolean; previous?: number; comparison?: MonthComparison;
}) {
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
      {comparison ? <SpendingChanges key={comparison.current.month} comparison={comparison} /> :
        spending !== undefined && <p className={styles.foot}>Matching days need spending records in both months.</p>}
      {previous !== undefined && spending !== undefined && <p className={styles.foot}>Spending vs. prior full calendar month · {displayAmount(spending - previous)} ({displayAmount(previous)} previously)</p>}
      {flow && flow.actual.incoming > 0 && <details>
        <summary>Income and other deposits</summary>
        <Activity events={flow.actual.events.filter(row => row.amount > 0).map(row => ({ ...row,
          status: row.income || isIncome(row.name) ? "Income" : "Excluded from income" }))} title="Posted deposits" />
        <p>To confirm another income source, add a separate “Income” field between | separators in the checking notes. Keep the original confirmation and source.</p>
      </details>}
      {filtered && <p className={styles.notice}>Summary uses the full month. Filters affect Spending Insights and the breakdowns only.</p>}
    </section>
  </>;
}

export function CheckingAccount({ flow, charges, sample }: { flow: CashFlow | null; charges: ReportContribution[]; sample: boolean }) {
  const { breakdown } = checkingSummary(flow?.actual.events ?? []);
  return <>
    <section className={`report-panel ${styles.panel}`} aria-labelledby="cash-flow">
      <div className="report-panel__heading">
        <h2 id="cash-flow">Checking Account</h2>
        <div className={styles.period}>
          <span>Wells Fargo checking</span>
          {flow && <span>{day(flow.forecast?.today ?? flow.monthStart)} – {displayDay(flow.forecast?.end ?? flow.through)}</span>}
        </div>
      </div>
      {flow ? <>
        {flow.forecast && <Forecast flow={flow.forecast} charges={charges} sample={sample} />}
        <Actual flow={flow} breakdown={breakdown} />
      </> : <p className="panel-empty">Cash flow unavailable. Check access to Checking Cash Flow and Bills &amp; Subscriptions.</p>}
    </section>
  </>;
}
