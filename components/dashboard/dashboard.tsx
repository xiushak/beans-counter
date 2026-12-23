import type { ReactNode } from "react";
import Form from "next/form";
import Link from "next/link";
import { displayAmount } from "@/lib/format";
import { categoryTotals, netCategory, reportCard, runningTotals, summarizeContributions } from "@/lib/reports/monthly";
import { WorkspaceNav } from "@/components/workspace-nav";
import { BeansproutPortrait } from "./beansprout-portrait";
import { Choices } from "./choices";
import { ContributionList } from "./contribution-list";
import { SpendingBreakdown } from "./spending-breakdown";
import { ReportMonth } from "./report-month";
import type {
  MonthlyReport,
  ReportContribution,
  ReportUnavailableReason,
} from "@/lib/reports/types";

const unavailableMessage: Record<ReportUnavailableReason, string> = {
  configuration: "The workbook connection needs to be configured.",
  "sheets-api-disabled": "Enable the Google Sheets API in the Google Cloud project used for Beans Counter sign-in, then choose View month.",
  "sheets-reconnect": "Choose Reconnect Google Sheets and allow read-only access with your owner account.",
  "workbook-access": "Check that the Google account you used to sign in can open the budgeting workbook.",
  "workbook-data": "The workbook’s report data could not be read. Check the Budget Data tab for formula errors or changed columns.",
  upstream: "Google Sheets didn’t return the report. Submit the month filter to try again.",
};

const monthFormatter = new Intl.DateTimeFormat("en-US", {
  month: "long",
  year: "numeric",
  timeZone: "UTC",
});

const dayFormatter = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  timeZone: "UTC",
});

function formatMonth(month: string) {
  return monthFormatter.format(new Date(`${month}-01T00:00:00Z`));
}

function formatDay(day: string) {
  return dayFormatter.format(new Date(`${day}T00:00:00Z`));
}

function options(selected: string[], values: string[]) {
  return [...new Set([...selected, ...values])].sort((a, b) => a.localeCompare(b));
}

type Filters = { cards: string[]; categories: string[] };

function ReportFilters({ month, availableMonths, cards, categories, rows }: Pick<MonthlyReport, "month" | "availableMonths"> & Filters & {
  rows: ReportContribution[];
}) {
  const months = [...new Set([month, ...availableMonths])].sort().reverse();

  return (
    <Form className="month-form" action="/" prefetch={false}>
      <div className="month-form__controls" key={month}>
        <div>
          <label htmlFor="report-month">Report month</label>
          <select id="report-month" name="month" defaultValue={month}>
            {months.map((option) => (
              <option key={option} value={option}>{formatMonth(option)}</option>
            ))}
          </select>
        </div>
        <button type="submit">View month</button>
      </div>
      <Choices
        key={JSON.stringify([month, cards, categories])}
        month={month}
        cards={cards}
        categories={categories}
        cardOptions={options(cards, rows.map(reportCard))}
        categoryOptions={options(categories, rows.map(netCategory))}
      />
    </Form>
  );
}

function MetricCard({ month, rows, title, amountMinor, explanation, emphasis = false }: {
  month: string;
  rows: ReportContribution[];
  title: string;
  amountMinor: number;
  explanation: string;
  emphasis?: boolean;
}) {
  const totals = runningTotals(rows, month);
  const low = Math.min(...totals);
  const high = Math.max(...totals);
  const y = (amount: number) => 60 - 56 * (amount - low) / (high - low || 1);
  const points = totals.map((amount, day) => `${day * 300 / (totals.length - 1)},${y(amount)}`);
  return (
    <article className={emphasis ? "metric-card metric-card--emphasis" : "metric-card"}>
      <h2>{title}</h2>
      <p className="metric-card__amount">{displayAmount(amountMinor)}</p>
      {rows.length > 0 && (
        <figure className="mb-3">
          <svg className="w-full h-16" viewBox="0 0 300 64" preserveAspectRatio="none" role="img" aria-label={`${title} running total by day`}>
            <path d={`M0 ${y(0)} H300`} stroke="currentColor" opacity=".25" />
            <polyline points={points.join(" ")} fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
          </svg>
          <figcaption className="flex justify-between text-xs">
            <span>Day 1</span><span>Running total</span><span>Day {totals.length - 1}</span>
          </figcaption>
        </figure>
      )}
      <p className="metric-card__description">{explanation}</p>
    </article>
  );
}

function BreakdownHeading({ month }: { month: string }) {
  return (
    <div className="report-panel__heading">
      <h2 id="contributions-heading">Transaction breakdown</h2>
      <Link className="report-panel__link" href={`/transactions?month=${month}`} prefetch={false}>
        Browse month’s transactions
      </Link>
    </div>
  );
}

export function Dashboard({ report: original, cards, categories, sessionControl }: Filters & {
  report: MonthlyReport; sessionControl?: ReactNode;
}) {
  const rows = original.status === "unavailable" ? [] : [...original.contributions.net, ...original.contributions.gross];
  const report = original.status === "unavailable" || (!cards.length && !categories.length)
    ? original
    : { ...original, ...summarizeContributions(original.contributions, cards, categories) };
  return (
    <>
      <a href="#spending-report" className="dashboard-skip">Skip to spending report</a>
      <WorkspaceNav current="/" sessionControl={sessionControl} />
      <main className="dashboard-frame dashboard" id="spending-report" tabIndex={-1}>
        <div className="overview-header">
          <div className="overview-hero">
            <div className="overview-hero__copy">
              <ReportMonth month={report.month} label={formatMonth(report.month)} />
              <h1>Spending overview</h1>
              {(report.source === "fixture" || (report.status !== "unavailable" && report.asOfDate)) && (
                <p className="dashboard__period">
                  {report.status !== "unavailable" && report.asOfDate && (
                    <span>Latest activity <time dateTime={report.asOfDate}>{formatDay(report.asOfDate)}</time></span>
                  )}
                  {report.source === "fixture" && <span className="sample-label">Sample data</span>}
                </p>
              )}
            </div>
            <BeansproutPortrait />
          </div>
          <ReportFilters month={report.month} availableMonths={report.availableMonths} cards={cards} categories={categories} rows={rows} />
        </div>
        {report.status === "unavailable" ? (
          <section className="report-panel report-notice" aria-labelledby="unavailable-heading">
            <h2 id="unavailable-heading">Report unavailable</h2>
            <p>{unavailableMessage[report.reason]}</p>
          </section>
        ) : report.status === "empty" ? (
          <section className="report-panel report-notice" aria-labelledby="empty-heading">
            <h2 id="empty-heading">No records for this month</h2>
            <p>Select another month to see your spending.</p>
          </section>
        ) : (
          <>
            {!report.contributions.net.length && !report.contributions.gross.length && (
              <p className="panel-empty">No transactions match these filters.</p>
            )}
            <div className="dashboard__metrics">
              <MetricCard
                month={report.month}
                rows={report.contributions.net}
                title="Net budget spending"
                amountMinor={report.netBudgetSpendingMinor}
                explanation="Budget spending after confirmed refunds, including eligible Venmo payments."
              />
              <MetricCard
                emphasis
                month={report.month}
                rows={report.contributions.gross}
                title="Gross card charges"
                amountMinor={report.grossCardChargesMinor}
                explanation="Card purchases before refunds, including unverified charge alerts."
              />
            </div>
            <div className="dashboard__details">
              <SpendingBreakdown
                id="card-subtotals-heading"
                title="Card subtotals"
                description="Gross charges by card"
                emptyMessage="No card charges for this selection."
                items={report.grossByCard}
                totalMinor={report.grossCardChargesMinor}
              />
              <SpendingBreakdown
                id="category-subtotals-heading"
                title="Spending by category"
                description="Net budget spending by category"
                emptyMessage="No net spending for this selection."
                items={categoryTotals(report.contributions.net)}
                totalMinor={report.netBudgetSpendingMinor}
              />
              <section className="report-panel" aria-labelledby="contributions-heading">
                <BreakdownHeading month={report.month} />
                <ContributionList
                  title="Net budget spending"
                  rows={report.contributions.net}
                  amountMinor={report.netBudgetSpendingMinor}
                  initialOpen={report.contributions.net.length > 0}
                  net
                />
                <ContributionList
                  title="Gross card charges"
                  rows={report.contributions.gross}
                  amountMinor={report.grossCardChargesMinor}
                  initialOpen={report.contributions.net.length === 0}
                />
              </section>
            </div>
          </>
        )}
      </main>
    </>
  );
}
