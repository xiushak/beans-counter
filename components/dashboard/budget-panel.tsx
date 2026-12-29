"use client";

import Link from "next/link";
import { useDisplayPreferences } from "@/components/display-preferences";
import { budgetProgress, budgetsForMonth } from "@/lib/preferences/budgets";
import { displayAmount } from "@/lib/format";

export function BudgetPanel({ totals, month }: { month: string; totals: { label: string; amountMinor: number }[] }) {
  const { budgets } = useDisplayPreferences();
  return <section className="report-panel grid gap-4" aria-labelledby="budget-heading">
    <div className="report-panel__heading">
      <h2 id="budget-heading">Category budgets</h2>
      <Link href="/settings#budgets" className="report-panel__link">Edit budgets</Link>
    </div>
    <p>Full month’s net spending before filters</p>
    {budgetProgress(budgetsForMonth(budgets, month), totals).map(({ category, limit, spent, remaining }) =>
      <div key={category} className="grid min-w-0 gap-1">
        <div className="flex flex-wrap justify-between gap-2">
          <strong className="break-words min-w-0">{category}</strong>
          <span>{displayAmount(spent)} of {displayAmount(limit)}</span>
        </div>
        <progress className="w-full accent-[var(--accent)]" aria-label={category + " budget used"}
          value={Math.min(limit, Math.max(0, spent))} max={limit} />
        <span className={remaining <= 0 ? "font-bold" : ""}>
          {remaining === 0 ? "Limit reached" : displayAmount(Math.abs(remaining)) + (remaining < 0 ? " over budget" : " left")}
        </span>
      </div>)}
  </section>;
}
