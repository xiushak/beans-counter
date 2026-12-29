import assert from "node:assert/strict";
import test from "node:test";
import { budgetProgress, budgetsForMonth, readBudgets } from "./budgets";

test("budget limits require a category and positive whole cents, one per category", () => {
  assert.deepEqual(readBudgets([
    null, { category: "", limit: 5 }, { category: "Food", limit: -5 }, { category: "Rent", limit: 2.5 },
    { category: " Travel ", limit: 1 }, { category: "Travel", limit: 500 },
  ]), [{ category: "Travel", limit: 500 }]);
});

test("dated limits preserve the legacy baseline, end and resume without changing earlier months", () => {
  const schedule = readBudgets([
    { category: "Food", limit: 100 },
    { category: "Food", effective: "2027-03", limit: 400 },
    { category: "Food", effective: "2027-01", limit: 200 },
    { category: "Food", effective: "2027-01", limit: 250 },
    { category: "Food", effective: "2027-02", limit: 0 },
    { category: "Food", effective: "2027-13", limit: 990 },
    { category: "Travel", effective: "2027-04", limit: 50 },
  ]);
  assert.equal(schedule.length, 5);
  const limits = (month: string) => budgetsForMonth(schedule, month).map(row => row.limit);
  assert.deepEqual(limits("2026-12"), [100]);
  assert.deepEqual(limits("2027-01"), [250]);
  assert.deepEqual(limits("2027-02"), []);
  assert.deepEqual(limits("2028-04"), [400, 50]);
});

test("budget progress keeps overages, refunds and unused categories distinct", () => {
  const budgets = ["Food", "Travel", "Books", "Rent"].map(category => ({ category, limit: 500 }));
  const rows = budgetProgress(budgets, [
    { label: "Food", amountMinor: 550 }, { label: "Travel", amountMinor: -100 }, { label: "Books", amountMinor: 500 },
  ]);
  assert.deepEqual(rows.map(row => row.remaining), [-50, 600, 0, 500]);
});
