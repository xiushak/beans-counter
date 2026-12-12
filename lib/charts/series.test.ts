import assert from "node:assert/strict";
import test from "node:test";

import type { ChartConfig } from "./config";
import { monthlyReportFixture } from "../reports/fixtures";
import { buildMonthlyReport } from "../reports/monthly";
import { buildChartDataset } from "./dataset";
import { buildChartSeries, monthWindow } from "./series";

const now = new Date("2026-12-10T12:00:00Z");
const dataset = buildChartDataset(monthlyReportFixture, now, "fixture");
const chart: ChartConfig = {
  id: "00000000-0000-4000-8000-000000000001",
  title: "Synthetic chart",
  metric: "gross",
  period: "day",
  ...monthWindow("2026-11"),
};

test("charts reconcile to the signed canonical reporting data", () => {
  const report = buildMonthlyReport(monthlyReportFixture, "2026-11", now);
  assert(report.status === "ready");
  const gross = buildChartSeries(dataset, chart);
  const net = buildChartSeries(dataset, { ...chart, metric: "net" });
  assert(gross && net);

  assert.equal(gross.reduce((sum, row) => sum + (row.amountMinor ?? 0), 0), report.grossCardChargesMinor);
  assert.equal(net.reduce((sum, row) => sum + (row.amountMinor ?? 0), 0), report.netBudgetSpendingMinor);
  assert.equal(gross[9].amountMinor, null);
  assert.equal(net[9].amountMinor, 1_500);
  assert.equal(net[17].amountMinor, -2_000);
  assert.equal(net[21].amountMinor, null);
});

test("net categories include split allocations and signed confirmed refunds", () => {
  const grocery = buildChartSeries(dataset, { ...chart, metric: "net", category: "Groceries" });
  const household = buildChartSeries(dataset, { ...chart, metric: "net", category: "Household" });
  assert(grocery && household);
  assert.equal(grocery[5].amountMinor, 6_000);
  assert.equal(grocery[17].amountMinor, -2_000);
  assert.equal(household[5].amountMinor, 4_000);
  assert.equal(household[17].amountMinor, null);
});

test("weeks start on Monday and the selected dates are inclusive", () => {
  const weekly = buildChartSeries(dataset, { ...chart, metric: "net", period: "week", start: "2026-11-07", end: "2026-11-18" });
  assert.deepEqual(weekly, [
    { startsOn: "2026-11-02", amountMinor: null },
    { startsOn: "2026-11-09", amountMinor: 6_500 },
    { startsOn: "2026-11-16", amountMinor: -2_000 },
  ]);
});

test("month and year grouping handle gaps across calendar boundaries", () => {
  assert.deepEqual(buildChartSeries(dataset, { ...chart, period: "month", start: "2026-10-01", end: "2026-12-01" }), [
    { startsOn: "2026-10-01", amountMinor: null },
    { startsOn: "2026-11-01", amountMinor: 20_000 },
    { startsOn: "2026-12-01", amountMinor: null },
  ]);
  assert.deepEqual(buildChartSeries(dataset, { ...chart, period: "year", start: "2026-01-01", end: "2027-01-01" }), [
    { startsOn: "2026-01-01", amountMinor: 20_000 },
    { startsOn: "2027-01-01", amountMinor: null },
  ]);
});

test("validates date ranges and preserves actual zero contributions", () => {
  assert.equal(buildChartSeries(dataset, { ...chart, end: "2026-02-30" }), null);
  assert.equal(buildChartSeries(dataset, { ...chart, end: "2027-12-31" }), null);
  const zero = { ...dataset, days: [{ date: "2026-11-02", gross: null, net: 0, categories: [], grossByCard: [], netByCard: [] }] };
  assert.deepEqual(buildChartSeries(zero, { ...chart, metric: "net", end: "2026-11-02" }), [
    { startsOn: "2026-11-01", amountMinor: null },
    { startsOn: "2026-11-02", amountMinor: 0 },
  ]);
  assert.deepEqual(monthWindow("2028-02"), { start: "2028-02-01", end: "2028-02-29" });
});

test("gross card endings stay separate while net uses the adjusted card name and category", () => {
  const [raw, adjusted] = monthlyReportFixture;
  const secondEnding: (string | number)[] = [...raw[1]];
  secondEnding[3] = "0099";
  const withSecondEnding = buildChartDataset([[...raw, secondEnding], adjusted], now, "fixture");
  const grossCard = withSecondEnding.cards.gross.find(({ label }) => label.endsWith("1122"));
  const extraCard = withSecondEnding.cards.gross.find(({ label }) => label.endsWith("0099"));
  assert(grossCard && extraCard);
  assert.deepEqual(buildChartSeries(withSecondEnding, { ...chart, period: "month", card: grossCard.value }),
    [{ startsOn: "2026-11-01", amountMinor: 15_000 }]);
  assert.deepEqual(buildChartSeries(withSecondEnding, { ...chart, period: "month", card: extraCard.value }),
    [{ startsOn: "2026-11-01", amountMinor: 2_500 }]);
  const net = { ...chart, metric: "net" as const, card: "Sample Everyday Card" };
  assert.deepEqual(buildChartSeries(dataset, { ...net, period: "month" }),
    [{ startsOn: "2026-11-01", amountMinor: 13_000 }]);
  const groceries = buildChartSeries(dataset, { ...net, category: "Groceries" });
  assert(groceries);
  assert.equal(groceries[5].amountMinor, 6_000);
  assert.equal(groceries[17].amountMinor, -2_000);
  assert.equal(groceries[21].amountMinor, null);
  assert.deepEqual(buildChartSeries(dataset, { ...chart, card: "Missing card", period: "month" }),
    [{ startsOn: "2026-11-01", amountMinor: null }]);
});
