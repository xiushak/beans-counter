"use client";

import { useRef, useState } from "react";
import { saveDisplayPreferences, useDisplayPreferences } from "@/components/display-preferences";
import { MAX_CATEGORY_LENGTH } from "@/lib/transactions/types";
import { displayAmount } from "@/lib/format";
import type { Budget } from "@/lib/preferences/budgets";

const field = "w-full min-w-0 min-h-11 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 text-[var(--foreground)]";

export function CategoryBudgets({ categories }: { categories: string[] }) {
  const { budgets, hidden } = useDisplayPreferences();
  const amountInput = useRef<HTMLInputElement>(null);
  const [category, setCategory] = useState("");
  const [amount, setAmount] = useState("");
  const [status, setStatus] = useState("");
  const options = [...new Set([...categories, ...budgets.map(row => row.category), "Uncategorized"])].sort();
  const name = category.trim();
  const existing = budgets.find(row => row.category === name);

  function save(next: Budget[], message: string) {
    try {
      saveDisplayPreferences({ budgets: next });
      setStatus(message);
      setCategory("");
      setAmount("");
    } catch {
      setStatus("Could not save. Allow site storage and try again.");
    }
  }

  return <section className="report-panel grid gap-3 my-4" id="budgets">
    <h2>Category budgets</h2>
    <p>Set a monthly limit for a category and all its subcategories. Overview uses the full month’s net spending, including hidden transactions. Limits repeat each month in this browser.</p>
    {hidden.includes("budgets") && <p>Turn on Category budgets under Overview panels to see progress.</p>}
    <form className="flex flex-wrap items-end gap-3" onChange={() => setStatus("")} onSubmit={event => {
      event.preventDefault();
      if (!name) return setStatus("Enter a category name.");
      const budget = { category: name, limit: Math.round(Number(amount) * 100) };
      save(existing ? budgets.map(row => row === existing ? budget : row) : [...budgets, budget], name + " budget saved.");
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
      <button className="account-action" type="submit">{existing ? "Update budget" : "Add budget"}</button>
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
        onClick={() => save(budgets.filter(item => item !== row), row.category + " budget removed.")}>Remove</button>
    </div>)}
  </section>;
}
