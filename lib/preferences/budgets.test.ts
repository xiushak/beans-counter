import assert from "node:assert/strict";
import test from "node:test";
import { budgetProgress, readBudgets } from "./budgets";

test("budget limits require a category and positive whole cents, one per category", () => {
  assert.deepEqual(readBudgets([
    null, { category: "", limit: 5 }, { category: "Food", limit: -5 }, { category: "Rent", limit: 2.5 },
    { category: " Travel ", limit: 1 }, { category: "Travel", limit: 500 },
  ]), [{ category: "Travel", limit: 500 }]);
});

test("budget progress keeps overages, refunds and unused categories distinct", () => {
  const budgets = ["Food", "Travel", "Books", "Rent"].map(category => ({ category, limit: 500 }));
  const rows = budgetProgress(budgets, [
    { label: "Food", amountMinor: 550 }, { label: "Travel", amountMinor: -100 }, { label: "Books", amountMinor: 500 },
  ]);
  assert.deepEqual(rows.map(row => row.remaining), [-50, 600, 0, 500]);
});
