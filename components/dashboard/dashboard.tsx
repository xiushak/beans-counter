import type { ReactNode } from "react";
import Form from "next/form";
import Link from "next/link";
import { displayAmount } from "@/lib/format";
import { filterMonthlyNet, netCategory } from "@/lib/reports/monthly";
import { WorkspaceNav } from "@/components/workspace-nav";
import { BeansproutPortrait } from "./beansprout-portrait";
import { ContributionList } from "./contribution-list";
import { ReportMonth } from "./report-month";
import type {
  CardSubtotal,
  MonthlyReport,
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

function ReportFilters({ month, availableMonths, category, categories }: Pick<MonthlyReport, "month" | "availableMonths"> & {
  category: string;
  categories: string[];
}) {
  const months = [...new Set([month, ...availableMonths])].sort().reverse();

  return (
    <Form className="month-form" action="/" prefetch={false}>
      <div className="month-form__controls" key={JSON.stringify([month, category])}>
        <div>
          <label htmlFor="report-month">Report month</label>
          <select id="report-month" name="month" defaultValue={month}>
            {months.map((option) => (
              <option key={option} value={option}>{formatMonth(option)}</option>
            ))}
          </select>
        </div>
        {(categories.length > 0 || category) && (
          <div>
            <label htmlFor="report-category">Category</label>
            <select id="report-category" name="category" defaultValue={category}>
              <option value="">All categories</option>
              {categories.map((option) => <option key={option} value={option}>{option}</option>)}
            </select>
          </div>
        )}
        <button type="submit">{categories.length > 0 || category ? "Apply filters" : "View month"}</button>
      </div>
    </Form>
  );
}

function MetricCard({ title, amountMinor, explanation, emphasis = false }: {
  title: string;
  amountMinor: number;
  explanation: string;
  emphasis?: boolean;
}) {
  return (
    <article className={emphasis ? "metric-card metric-card--emphasis" : "metric-card"}>
      <h2>{title}</h2>
      <p className="metric-card__amount">{displayAmount(amountMinor)}</p>
      <p className="metric-card__description">{explanation}</p>
    </article>
  );
}

function CardSubtotals({ cards, grossMinor }: { cards: CardSubtotal[]; grossMinor: number }) {
  return (
    <section className="report-panel" aria-labelledby="card-subtotals-heading">
      <h2 id="card-subtotals-heading">Card subtotals</h2>
      <p className="report-panel__description">Gross charges by card</p>
      {cards.length === 0 ? (
        <p className="panel-empty">No card charges for this month.</p>
      ) : (
        <dl className="card-subtotals">
          {cards.map((card) => (
            <div className="card-subtotals__item" key={card.key}>
              <dt>{card.label}</dt>
              <dd>{displayAmount(card.amountMinor)}</dd>
              {grossMinor > 0 && card.amountMinor >= 0 && (
                <dd className="card-subtotals__meter-cell" aria-hidden="true">
                  <meter
                    className="card-subtotals__meter"
                    min={0}
                    max={grossMinor}
                    value={Math.min(card.amountMinor, grossMinor)}
                  />
                </dd>
              )}
            </div>
          ))}
        </dl>
      )}
    </section>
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

export function Dashboard({ report, category = "", sessionControl }: {
  report: MonthlyReport; category?: string; sessionControl?: ReactNode;
}) {
  const netRows = report.status === "unavailable" ? [] : report.contributions.net;
  const categories = [...new Set([...netRows.map(netCategory), category].filter(Boolean))].sort((a, b) => a.localeCompare(b));
  const filtered = category ? filterMonthlyNet(netRows, category) : null;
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
          <ReportFilters month={report.month} availableMonths={report.availableMonths} category={category} categories={categories} />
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
        ) : filtered ? (
          <>
            <MetricCard
              emphasis
              title={`Net budget spending · ${category}`}
              amountMinor={filtered.amountMinor}
              explanation="Budget spending after confirmed refunds, including eligible Venmo payments."
            />
            <section className="report-panel category-breakdown" aria-labelledby="contributions-heading">
              <BreakdownHeading month={report.month} />
              {filtered.rows.length ? (
                <ContributionList title={category} rows={filtered.rows} amountMinor={filtered.amountMinor} initialOpen net />
              ) : <p className="panel-empty">No net spending in this category for this month.</p>}
            </section>
          </>
        ) : (
          <>
            <div className="dashboard__metrics">
              <MetricCard
                title="Net budget spending"
                amountMinor={report.netBudgetSpendingMinor}
                explanation="Budget spending after confirmed refunds, including eligible Venmo payments."
              />
              <MetricCard
                emphasis
                title="Gross card charges"
                amountMinor={report.grossCardChargesMinor}
                explanation="Card purchases before refunds, including unverified charge alerts."
              />
            </div>
            <div className="dashboard__details">
              <CardSubtotals cards={report.grossByCard} grossMinor={report.grossCardChargesMinor} />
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
