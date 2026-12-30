"use client";

import { useState } from "react";
import { displayAmount } from "@/lib/format";
import { spendingChanges } from "@/lib/reports/comparison";
import type { MonthComparison } from "@/lib/reports/types";
import { ContributionList } from "./contribution-list";

function difference(delta: number) {
  return delta === 0 ? "No change" : displayAmount(Math.abs(delta)) + (delta > 0 ? " more" : " less");
}

const monthLabel = new Intl.DateTimeFormat("en-US", { month: "short", year: "numeric", timeZone: "UTC" });
const label = (month: string) => monthLabel.format(new Date(month + "-01T00:00:00Z"));

export function SpendingChanges({ comparison }: { comparison: MonthComparison }) {
  const { current, prior, days } = comparison;
  const [dimension, setDimension] = useState<"category" | "merchant">("category");
  const [open, setOpen] = useState(false);
  const [selected, setSelected] = useState("");
  const changes = open ? spendingChanges(comparison, dimension) : [];
  const period = days === 1 ? "Day 1" : "Days 1–" + days;
  return <div className="mt-4">
    <p><strong>{difference(current.total - prior.total)}</strong> in net spending over {days === 1 ? "the first day" : "the first " + days + " days"}</p>
    <small>{period} of {label(current.month)} ({displayAmount(current.total)}) vs. {label(prior.month)} ({displayAmount(prior.total)})</small>
    <details onToggle={event => setOpen(event.currentTarget.open)}>
      <summary>What’s changed?</summary>
      {open && <>
        <div role="group" aria-label="Group changes by" className="flex flex-wrap gap-2">
          {(["category", "merchant"] as const).map(option => <button type="button" key={option}
            className={dimension === option ? "account-action account-action--primary" : "account-action"}
            aria-pressed={dimension === option}
            onClick={() => { setDimension(option); setSelected(""); }}>
            {option === "category" ? "By category" : "By merchant"}
          </button>)}
        </div>
        {!changes.length && <p className="mt-3">All totals match for these days.</p>}
        <ul className="max-h-96 overflow-auto mt-2">
          {changes.map(group => <li key={group.label} className="border-t border-[var(--border)]">
            <button type="button" className="w-full py-3 text-left cursor-pointer hover:bg-[var(--surface-soft)]"
              aria-expanded={selected === group.label} onClick={() => setSelected(selected === group.label ? "" : group.label)}>
              <span className="flex justify-between flex-wrap gap-1">
                <strong>{group.label}</strong>
                <span>{difference(group.delta)}</span>
              </span>
              <small>{displayAmount(group.prior.total)} → {displayAmount(group.current.total)} · {selected === group.label ? "Hide" : "Show"} transactions</small>
            </button>
            {selected === group.label && (["current", "prior"] as const).map(key =>
              <ContributionList key={key} title={label(comparison[key].month)} rows={group[key].rows}
                amountMinor={group[key].total} net initialOpen />)}
          </li>)}
        </ul>
      </>}
    </details>
  </div>;
}
