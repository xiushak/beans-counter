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
  return (
    <section className="report-panel" aria-labelledby={id}>
      <h2 id={id}>{title}</h2>
      <p className="report-panel__description">{description}</p>
      {items.length === 0 ? (
        <p className="panel-empty">{emptyMessage}</p>
      ) : (
        <div>
          {totalMinor > 0 && items.every((item) => item.amountMinor >= 0) && (
            <div className="spending-breakdown__bar" aria-hidden="true">
              {items.map((item) => (
                <span
                  key={item.key}
                  className={paint.segment}
                  style={{ width: `${item.amountMinor / totalMinor * 100}%`, backgroundColor: colors.get(item.key) }}
                />
              ))}
            </div>
          )}
          {items.some((item) => item.amountMinor < 0) && (
            <p className="report-panel__description">The percentage bar is unavailable when a subtotal is negative.</p>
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
                    {totalMinor !== 0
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

