"use client";

import { useRef, useState } from "react";
import { saveDisplayPreferences, useDisplayPreferences } from "@/components/display-preferences";
import { MAX_CATEGORY_LENGTH } from "@/lib/transactions/types";
import { displayAmount } from "@/lib/format";
import { chartToday } from "@/lib/charts/ranges";
import { isMonth } from "@/lib/reports/date-filters";
import { budgetsForMonth, readBudgets, type Budget } from "@/lib/preferences/budgets";

const field = "w-full min-w-0 min-h-11 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 text-[var(--foreground)]";

export function CategoryBudgets({ categories, currentMonth }: { categories: string[]; currentMonth: string }) {
  const { budgets: history, hidden } = useDisplayPreferences();
  const [month, setMonth] = useState(currentMonth);
  const validMonth = isMonth(month) && month >= currentMonth;
  const budgets = validMonth ? budgetsForMonth(history, month) : [];
  const amountInput = useRef<HTMLInputElement>(null);
  const [category, setCategory] = useState("");
  const [amount, setAmount] = useState("");
  const [status, setStatus] = useState("");
  const options = [...new Set([...categories, ...history.map(row => row.category), "Uncategorized"])].sort();
  const name = category.trim();
  const existing = budgets.find(row => row.category === name);

  function save(change: Budget, message: string) {
    if (!validMonth || month < chartToday().slice(0, 7)) {
      return setStatus("Choose the current month or a future month.");
    }
    try {
      saveDisplayPreferences({ budgets: readBudgets([...history, { ...change, effective: month }]) });
      setStatus(message);
      setCategory("");
      setAmount("");
    } catch {
      setStatus("Could not save. Allow site storage and try again.");
    }
  }

  return <section className="report-panel grid gap-3 my-4" id="budgets">
    <h2>Category budgets</h2>
    <p>Set a monthly limit for a category and all its subcategories. Overview uses the full month’s net spending, including hidden transactions. Changes start in the selected month and continue until the next change for that category in this browser. Earlier months keep their limits.</p>
    <label className="grid gap-1 max-w-xs">Effective month
      <input type="month" value={month} min={currentMonth} max="2199-12" className={field} onChange={e => {
        setMonth(e.target.value);
        setCategory("");
        setAmount("");
        setStatus("");
      }} />
    </label>
    {!validMonth && <p role="alert">Choose this month or later (YYYY-MM).</p>}
    {hidden.includes("budgets") && <p>Turn on Category budgets under Overview panels to see progress.</p>}
    <form className="flex flex-wrap items-end gap-3" onChange={() => setStatus("")} onSubmit={event => {
      event.preventDefault();
      if (!name) return setStatus("Enter a category name.");
      const budget = { category: name, limit: Math.round(Number(amount) * 100) };
      save(budget, name + " budget saved starting " + month + ".");
    }}>
      <label className="grid gap-1 min-w-0 flex-[2_1_14rem]">Category name
        <input className={field} list="budget-categories" required maxLength={MAX_CATEGORY_LENGTH}
          placeholder="Match the name on Overview" value={category} onChange={e => setCategory(e.target.value)} />
      </label>
      <datalist id="budget-categories">{options.map(item => <option key={item} value={item} />)}</datalist>
      <label className="grid gap-1 min-w-0 flex-[1_1_10rem]">Monthly limit (USD)
        <input ref={amountInput} className={field} type="number" min=".01" max="9999999999" step=".01" required
          value={amount} onChange={e => setAmount(e.target.value)} />
      </label>
      <button className="account-action" type="submit" disabled={!validMonth}>{existing ? "Update budget" : "Add budget"}</button>
    </form>
    <p role="status">{status}</p>
    {budgets.map(row => <div className="flex flex-wrap items-center gap-2" key={row.category}>
      <strong className="flex-1 break-words min-w-0">{row.category}</strong>
      <span>{displayAmount(row.limit)}</span>
      <button className="account-action" aria-label={`Edit ${row.category} budget`} onClick={() => {
        setCategory(row.category);
        setAmount(String(row.limit / 100));
        setStatus("");
        amountInput.current?.focus();
      }}>Edit</button>
      <button className="account-action" aria-label={`Remove ${row.category} budget`}
        onClick={() => save({ category: row.category, limit: 0 }, row.category + " budget removed starting " + month + ".")}>Remove</button>
    </div>)}
    {history.length > 0 && <details>
      <summary className="cursor-pointer">Budget history and scheduled changes</summary>
      <ul className="grid gap-2 mt-3">
        {[...history].sort((a, b) => (b.effective ?? "").localeCompare(a.effective ?? "")).map(row =>
          <li key={JSON.stringify([row.category, row.effective])} className="flex flex-wrap gap-2">
            <span>{row.effective ?? "Original limit"}</span>
            <strong className="flex-1 min-w-0 break-words">{row.category}</strong>
            <span>{row.limit ? displayAmount(row.limit) : "Removed"}</span>
          </li>)}
      </ul>
    </details>}
  </section>;
}
