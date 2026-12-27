"use client";

import { useState } from "react";
import { sector, spendingSlices } from "@/lib/reports/donut";
import styles from "./donut.module.css";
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
  const rows = spendingSlices(items, totalMinor);
  const colors = assignBreakdownColors(rows.map(row => row.key));
  const [hover, setHover] = useState<string>();
  const [selected, setSelected] = useState<string>();
  const active = rows.find(row => row.key === (hover ?? selected));
  const chart = rows.some(row => row.share !== null);
  const toggle = (key: string) => setSelected(value => value === key ? undefined : key);
  const interaction = (key: string) => ({
    onMouseEnter: () => setHover(key),
    onMouseLeave: () => setHover(undefined),
    onClick: () => { setHover(undefined); toggle(key); },
  });

  return (
    <section className={`report-panel ${styles.panel}`} aria-labelledby={id}
      onKeyDown={event => { if (event.key === "Escape") { setSelected(undefined); setHover(undefined); } }}>
      <h2 id={id}>{title}</h2>
      <p className="report-panel__description">{description}</p>
      {!rows.length ? <p className="panel-empty">{emptyMessage}</p> :
        <div className={chart ? styles.layout : undefined}>
          {chart ? <div className={styles.ring}>
            <svg viewBox="0 0 200 200" aria-hidden="true">
              {rows.map(row => {
                if (!row.share) return null;
                const color = colors.get(row.key);
                return <g key={row.key} data-muted={!!active && active !== row}
                  fill={color} stroke={color} {...interaction(row.key)}>
                  {row.share === 1 ? <circle cx="100" cy="100" r="81" strokeWidth="27" fill="none" />
                    : <path {...sector(row.start, row.share)} strokeLinejoin="round" />}
                </g>;
              })}
            </svg>
            <div className={styles.center}>
              <span>{active?.label ?? "Total spending"}</span>
              <strong>{displayAmount(active?.amountMinor ?? totalMinor)}</strong>
              {active && <span>{percent.format(active.share ?? 0)}</span>}
            </div>
          </div> : <p className="panel-empty">Pie charts need a positive total and no negative subtotals.</p>}
          <ul className={styles.legend}>
            {rows.map(row => {
              const grouped = row.children.length > 0;
              const expanded = selected === row.key;
              return <li key={row.key}>
                <button type="button" className={styles.row} data-active={active === row}
                  aria-pressed={grouped ? undefined : expanded} aria-expanded={grouped ? expanded : undefined}
                  onFocus={() => setHover(row.key)} onBlur={() => setHover(undefined)}
                  disabled={!chart} {...interaction(row.key)}>
                  <i style={{ backgroundColor: colors.get(row.key) }} />
                  <span>{row.label}{grouped && ` (${row.children.length}) ${expanded ? "−" : "+"}`}</span>
                  <span>{displayAmount(row.amountMinor)}
                    {row.share !== null && <small>{percent.format(row.share)}</small>}
                  </span>
                </button>
                {grouped && expanded && <ul className={styles.children}>
                  {row.children.map(child => <li key={child.key}><span>{child.label}</span>
                    <span>{displayAmount(child.amountMinor)} · {percent.format(child.amountMinor / totalMinor)}</span>
                  </li>)}
                </ul>}
              </li>;
            })}
          </ul>
        </div>}
    </section>
  );
}
