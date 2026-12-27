import paint from "../charts/paint.module.css";
import { displayAmount } from "@/lib/format";
import { assignBreakdownColors } from "@/lib/reports/breakdown-colors";

type SpendingBreakdownProps = {
  id: string;
  title: string;
  description: string;
  emptyMessage: string;
  items: { key: string; label: string; amountMinor: number }[];
  totalMinor: number;
};

const percent = new Intl.NumberFormat("en-US", { style: "percent", maximumFractionDigits: 1 });

export function SpendingBreakdown({ id, title, description, emptyMessage, items, totalMinor }: SpendingBreakdownProps) {
  const colors = assignBreakdownColors(items.map((item) => item.key));
  const hasCredits = items.some(item => item.amountMinor < 0);
  const canChart = totalMinor > 0 && !hasCredits;
  let cumulative = 0;
  const slices = canChart ? items.map(item => {
    const start = cumulative;
    cumulative += item.amountMinor;
    return `${colors.get(item.key)} ${start / totalMinor * 100}% ${cumulative / totalMinor * 100}%`;
  }) : [];
  return (
    <section className="report-panel" aria-labelledby={id}>
      <h2 id={id}>{title}</h2>
      <p className="report-panel__description">{description}</p>
      {items.length === 0 ? (
        <p className="panel-empty">{emptyMessage}</p>
      ) : (
        <div>
          {canChart && (
            <div className="spending-breakdown__pie" aria-hidden="true"
              style={{ backgroundImage: `conic-gradient(${slices.join(", ")})` }} />
          )}
          {hasCredits && (
            <p className="report-panel__description">A subtotal is negative, so the amounts are shown without a pie chart.</p>
          )}
          <dl className="spending-breakdown">
            {items.map((item) => (
              <div className="spending-breakdown__item" key={item.key}>
                <dt>
                  <span className={paint.swatch} style={{ backgroundColor: colors.get(item.key) }} aria-hidden="true" />
                  {item.label}
                </dt>
                <dd>
                  {displayAmount(item.amountMinor)}
                  <span className="spending-breakdown__percentage">
                    {canChart
                      ? percent.format(item.amountMinor / totalMinor)
                      : "—"}
                  </span>
                </dd>
              </div>
            ))}
          </dl>
        </div>
      )}
    </section>
  );
}

