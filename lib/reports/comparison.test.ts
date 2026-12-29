import assert from "node:assert/strict";
import test from "node:test";
import { comparisonDays, spendingChanges } from "./comparison";
import { buildMonthlyReport } from "./monthly";
import { monthlyReportFixture } from "./fixtures";

function allocation(date: string, merchant: string, category: string, amount: number) {
  const serial = Date.parse(date) / 86_400_000 + 25_569;
  return [serial, "Card", merchant, "Charge", amount, "Posted", category, "", "", "", "", "", amount];
}

test("matched days never extend past either month or into a future month", () => {
  assert.equal(comparisonDays("2024-03", "2024-03-31"), 29);
  assert.equal(comparisonDays("2025-03", "2025-03-31"), 28);
  assert.equal(comparisonDays("2025-02", "2025-03-31"), 28);
  assert.equal(comparisonDays("2025-04", "2025-03-31"), 0);
  assert.equal(comparisonDays("2025-01", "2025-01-09"), 9);
});

test("compare calendar days in Pacific time, preserving signed allocations and prior full month", () => {
  const data = [[monthlyReportFixture[0][0]], [
    monthlyReportFixture[1][0],
    allocation("2026-12-02", "Meals", "Food", 50),
    allocation("2026-12-10", "Other", "Travel", 20),
    allocation("2026-12-28", "Late", "Gifts", 40),
    allocation("2027-01-01", "MEALS", "Food", 90),
    allocation("2027-01-08", "MEALS", "Food", -10),
    allocation("2027-01-09", "MEALS", "Home", 10),
    allocation("2027-01-10", "Books", "Shopping", 25),
    allocation("2027-01-11", "Late", "Travel", 70),
  ]];
  const report = buildMonthlyReport(data, "2027-01", new Date("2027-01-11T07:59:00Z"));
  assert(report.status === "ready" && report.comparison);
  assert.equal(report.previousSpending, 11000);
  assert.equal(report.netBudgetSpendingMinor, 18500);
  const { comparison } = report;
  assert.equal(comparison.days, 10);
  assert.equal(comparison.current.total, 11500);
  assert.equal(comparison.prior.total, 7000);
  assert.deepEqual(spendingChanges(comparison, "category").map(g => [g.label, g.delta]),
    [["Food", 3000], ["Shopping", 2500], ["Travel", -2000], ["Home", 1000]]);
  const merchants = spendingChanges(comparison, "merchant");
  assert.equal(merchants[0].delta, 4000);
  assert.equal(merchants[0].current.rows.length, 3);
  assert.equal(merchants[0].prior.rows.length, 1);
  assert.equal(merchants.reduce((sum, g) => sum + g.delta, 0), 4500);
});

test("an empty comparison window is distinct from a recorded zero", () => {
  const rows = [monthlyReportFixture[1][0], allocation("2026-10-31", "Old", "Dining", 50), allocation("2026-11-01", "New", "Dining", 5)];
  const read = () => buildMonthlyReport([[monthlyReportFixture[0][0]], rows], "2026-11", new Date("2026-11-15T15:00Z"));
  const missing = read();
  assert(missing.status === "ready");
  assert.equal(missing.comparison, undefined);
  rows.push(allocation("2026-10-01", "Old", "Dining", 0));
  const zero = read();
  assert(zero.status === "ready");
  assert.equal(zero.comparison?.prior.total, 0);
});
