import { BudgetPanel } from "./budget-panel";
import { OverviewPanels } from "./overview-panels";
import { displayAmount } from "@/lib/format";
import { chartToday } from "@/lib/charts/ranges";
import { categoryGroups } from "@/lib/reports/category-filters";
import { CheckingAccount, MonthlySummary } from "./cash-flow-panel";
import type { CashFlow } from "@/lib/planning/cash-flow";
import { Trend } from "./trend";
import { isIncome } from "@/lib/planning/checking-summary";
import type { ReactNode } from "react";
import Form from "next/form";
import { BeansproutLine } from "@/lib/delights/beansprout-line";
import { activityGap } from "@/lib/reports/coverage";
import Link from "next/link";
import { categoryTotals, netCardTotals, reportCard, runningSavings, summarizeContributions } from "@/lib/reports/monthly";
import { WorkspaceNav } from "@/components/workspace-nav";
import { BeansproutPortrait } from "@/lib/delights/beansprout-portrait";
import tail from "@/lib/delights/tail.module.css";
import { SurprisePaw } from "@/lib/delights/surprise-paw";
import { EasterEggs } from "@/lib/delights/easter-eggs/easter-eggs";
import { Choices } from "@/components/filter-choices";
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

type Filters = { cards: string[]; categories: string[]; childKeys: string[] };

function ReportFilters({ month, availableMonths, cards, categories, childKeys, rows }: Pick<MonthlyReport, "month" | "availableMonths"> & Filters & {
  rows: ReportContribution[];
}) {
  const [year, number] = month.split("-").map(Number);
  const adjacent = (offset: number) => new Date(Date.UTC(year, number - 1 + offset, 1)).toISOString().slice(0, 7);
  const months = [...new Set([month, chartToday().slice(0, 7), ...availableMonths])].sort().reverse();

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
        <div className="flex gap-3">
          <Link href={`/?month=${adjacent(-1)}`} className="account-action" aria-label="Previous month">←</Link>
          {month < chartToday().slice(0, 7) && <Link href={`/?month=${adjacent(1)}`} className="account-action" aria-label="Next month">→</Link>}
        </div>
      </div>
      <Choices
        key={JSON.stringify([month, cards, categories, childKeys])}
        month={month}
        cards={cards}
        categories={categories}
        cardOptions={options(cards, rows.map(reportCard))}
        groups={categoryGroups(rows, categories, childKeys)}
        childKeys={childKeys}
      />
    </Form>
  );
}

function SpendingInsights({ month, rows, flow }: { month: string; rows: ReportContribution[]; flow: CashFlow | null }) {
  const receipts = flow?.actual.events.filter(row => row.amount > 0 && (row.income || isIncome(row.name))) ?? [];
  const totals = runningSavings(rows, month, receipts, chartToday());
  return (
    <article className={`metric-card metric-card--emphasis ${tail.flick}`}>
      <SurprisePaw />
      <h2>Spending Insights</h2>
      {totals.length ? <>
        <p className="metric-card__amount">{displayAmount(totals.at(-1)!)}</p>
        <figure className="mb-3">
          <Trend totals={totals} label="Running income minus net spending by day" start={month + "-01"}
            events={[...receipts, ...rows.map(row => ({ day: row.date, name: row.label, amount: -row.amountMinor }))]} />
          <figcaption className="flex justify-between text-xs">
            <span>Start · $0</span><span>Running savings</span><span>Day {totals.length - 1}</span>
          </figcaption>
        </figure>
        <p className="metric-card__description">Paychecks and other income raise the line. Net spending lowers it.</p>
      </> : <p>Waiting for recorded income to chart savings.</p>}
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

export function Dashboard({ report: original, cashFlow, cards, categories, childKeys, sessionControl }: Filters & {
  report: MonthlyReport; cashFlow: CashFlow | null; sessionControl?: ReactNode;
}) {
  const gap = original.status === "ready" ? activityGap(original.month,
    [...original.contributions.gross, ...original.contributions.net].map(row => row.date)) : 0;
  const rows = original.status === "unavailable" ? [] : original.contributions.net;
  const hasFilters = cards.length + categories.length + childKeys.length > 0;
  const report = original.status === "unavailable" || !hasFilters
    ? original
    : { ...original, ...summarizeContributions(original.contributions, cards, categories, childKeys) };
  return (
    <>
      <a href="#spending-report" className="dashboard-skip">Skip to spending report</a>
      <WorkspaceNav current="/" sessionControl={sessionControl} />
      <main className="dashboard-frame dashboard" id="spending-report" tabIndex={-1}>
        <EasterEggs />
        <div className="overview-header">
          <div className="overview-hero">
            <div className="overview-hero__copy">
              <ReportMonth month={report.month} label={formatMonth(report.month)} />
              <h1>Monthly overview</h1>
              {(report.source === "fixture" || (report.status !== "unavailable" && report.asOfDate)) && (
                <p className="dashboard__period">
                  {report.status !== "unavailable" && report.asOfDate && (
                    <span>Latest activity <time dateTime={report.asOfDate}>{formatDay(report.asOfDate)}</time></span>
                  )}
                  {report.source === "fixture" && <span className="sample-label">Sample data</span>}
                </p>
              )}
            </div>
            <BeansproutPortrait filterKey={JSON.stringify([report.month, cards, categories, childKeys])} />
          </div>
          <ReportFilters month={report.month} availableMonths={report.availableMonths} cards={cards} categories={categories} childKeys={childKeys} rows={rows} />
        </div>
        {report.status === "unavailable" ? (
          <section className="report-panel report-notice" aria-labelledby="unavailable-heading">
            <h2 id="unavailable-heading">Report unavailable</h2>
            <p>{unavailableMessage[report.reason]}</p>
          </section>
        ) : report.status === "empty" ? (
          <section className="report-panel report-notice" aria-labelledby="empty-heading">
            <h2 id="empty-heading">No records for this month</h2>
            <p>Select another month to see your spending. <BeansproutLine scene="emptyMonth" /></p>
          </section>
        ) : (
          <>
            {!report.contributions.net.length && hasFilters && (
              <p className="panel-empty">No transactions match these filters. <BeansproutLine scene="noMatches" /></p>
            )}
            {gap > 0 && <p className="panel-empty"><strong>Possible partial data.</strong> {gap} consecutive days have no spending records before filters. Check card statements for missing purchases.</p>}
          </>
        )}
        <OverviewPanels month={original.month} spending={original.status === "ready" ? original.netBudgetSpendingMinor : undefined}
          panels={{
            summary: <MonthlySummary flow={cashFlow} filtered={hasFilters}
              spending={original.status === "ready" ? original.netBudgetSpendingMinor : undefined}
              previous={original.status === "ready" ? original.previousSpending : undefined}
              comparison={original.status === "ready" ? original.comparison : undefined} />,
            insights: report.status === "ready" && <SpendingInsights month={report.month} rows={report.contributions.net} flow={cashFlow} />,
            category: report.status === "ready" && <SpendingBreakdown
              filter="category" month={report.month}
              id="category-subtotals-heading"
              title="Spending by category"
              description="Net budget spending by category"
              emptyMessage="No net spending for this selection."
              items={categoryTotals(report.contributions.net)}
              totalMinor={report.netBudgetSpendingMinor}
            />,
            card: report.status === "ready" && <SpendingBreakdown
              filter="card" month={report.month}
              id="card-subtotals-heading"
              title="Spending by card"
              description="Net budget spending by card"
              emptyMessage="No net spending for this selection."
              items={netCardTotals(report.contributions.net)}
              totalMinor={report.netBudgetSpendingMinor}
            />,
            budgets: original.status !== "unavailable" && <BudgetPanel month={original.month} totals={categoryTotals(rows)} />,
            checking: <CheckingAccount flow={cashFlow} sample={original.source === "fixture"} charges={original.status === "ready" ? original.contributions.gross : []} />,
            transactions: report.status === "ready" && <section className="report-panel dashboard__transactions min-w-0" aria-labelledby="contributions-heading">
              <BreakdownHeading month={report.month} />
              <ContributionList
                title="Net budget spending"
                rows={report.contributions.net}
                amountMinor={report.netBudgetSpendingMinor}
                initialOpen={report.contributions.net.length > 0}
                net
              />
            </section>,
          }}
        />
      </main>
    </>
  );
}
