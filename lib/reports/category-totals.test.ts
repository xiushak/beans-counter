import assert from "node:assert/strict";
import test from "node:test";
import { categoryTotals } from "./monthly";
import type { ReportContribution } from "./types";

function row(category: string | undefined, amountMinor: number): ReportContribution {
  return { key: "synthetic", date: "2026-11-01", label: "Example", category, amountMinor };
}

test("category totals combine allocations and refunds, with uncategorized spending included", () => {
  assert.deepEqual(categoryTotals([
    row(" Dining ", 5000), row("Dining", -1000), row("Groceries", 3000),
    row(undefined, 200), row(" ", 300), row("Refunds", -600),
  ]), [
    { key: "Dining", label: "Dining", amountMinor: 4000 },
    { key: "Groceries", label: "Groceries", amountMinor: 3000 },
    { key: "Uncategorized", label: "Uncategorized", amountMinor: 500 },
    { key: "Refunds", label: "Refunds", amountMinor: -600 },
  ]);
});

test("empty spending stays empty and equal totals use category order", () => {
  assert.deepEqual(categoryTotals([]), []);
  assert.deepEqual(categoryTotals([row("Travel", 100), row("Dining", 100)]).map((item) => item.key), ["Dining", "Travel"]);
});
