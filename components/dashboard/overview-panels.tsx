"use client";

import { Fragment, type ReactNode } from "react";
import { useDisplayPreferences } from "@/components/display-preferences";
import { budgetsForMonth } from "@/lib/preferences/budgets";
import type { Panel } from "@/lib/preferences/display";
import { displayAmount } from "@/lib/format";

export function OverviewPanels({ month, spending, panels }: { month: string; spending?: number; panels: Record<Panel, ReactNode> }) {
  const { order, hidden, limit, budgets } = useDisplayPreferences();
  const visible = order.filter(id => panels[id] && !hidden.includes(id) && (id !== "budgets" || budgetsForMonth(budgets, month).length));
  return <>
    {limit > 0 && spending !== undefined && spending >= limit &&
      <p className="report-panel mt-4" role="status">
        <strong>Monthly spending alert</strong> · {displayAmount(spending)} in net spending has reached your {displayAmount(limit)} threshold.
      </p>}
    <div className="dashboard__details">
      {visible.map((id) => {
        const wide = id === "budgets" || id === "checking" || id === "transactions";
        return wide ? <div className="min-w-0 col-span-full" key={id}>{panels[id]}</div>
          : <Fragment key={id}>{panels[id]}</Fragment>;
      })}
      {!visible.length && hidden.length > 0 && <p>Choose panels in Settings to display more of this overview.</p>}
    </div>
  </>;
}
