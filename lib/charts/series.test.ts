import assert from "node:assert/strict";
import test from "node:test";

import type { ChartConfig } from "./config";
import { monthlyReportFixture } from "../reports/fixtures";
import { buildMonthlyReport } from "../reports/monthly";
import { MAX_CATEGORY_LENGTH } from "../transactions/types";
import { parseChartConfigs, parseWorkbookEdit } from "../workbook/schema";
import { buildChartDataset } from "./dataset";
import { buildChartSeries, monthWindow, resolveChartCard } from "./series";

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

test("long category names remain available and match the chart series exactly", () => {
  const category = "類".repeat(MAX_CATEGORY_LENGTH);
  const [raw, adjusted] = monthlyReportFixture;
  const [header, first, ...rows] = adjusted;
  const withLongCategory = buildChartDataset([raw, [
    header, [...first.slice(0, 6), category, ...first.slice(7)], ...rows,
  ]], now, "fixture");
  assert.ok(withLongCategory.categories.includes(category));
  assert.equal(buildChartSeries(withLongCategory, { ...chart, metric: "net", category })?.[25].amountMinor, 2_500);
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

test("renders 366 inclusive periods and rejects 367", () => {
  const leapYear = { ...chart, start: "2024-01-01", end: "2024-12-31" };
  const daily = buildChartSeries(dataset, leapYear);
  assert.equal(daily?.length, 366);
  assert.equal(daily?.at(-1)?.startsOn, leapYear.end);
  assert.equal(buildChartSeries(dataset, { ...leapYear, end: "2025-01-01" }), null);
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

test("saved padded card selections resolve to current keys without changing the layout", () => {
  const [raw, adjusted] = monthlyReportFixture;
  const paddedGross: (string | number)[] = [...raw[1]];
  paddedGross[2] = " Card ";
  const secondEnding = [...paddedGross];
  secondEnding[3] = "0099";
  secondEnding[6] = 10;
  const paddedNet = [...adjusted[1]];
  paddedNet[1] = " Card ";
  paddedNet[12] = 15;
  const current = buildChartDataset([
    [raw[0], paddedGross, secondEnding],
    [adjusted[0], paddedNet, adjusted[2]],
  ], now, "fixture");

  const savedGrossCard = JSON.stringify([" Card ", "1122"]);
  const saved: ChartConfig[] = [
    { ...chart, period: "month", card: savedGrossCard },
    { ...chart, id: "00000000-0000-4000-8000-000000000002", metric: "net", period: "month", category: "Shopping", card: " Card " },
  ];
  const loaded = parseChartConfigs(JSON.parse(JSON.stringify(saved)));
  assert(loaded);
  const [gross, net] = loaded;
  assert.equal(current.cards.gross.find(({ value }) => value === resolveChartCard(current, gross))?.label, "Card ending in 1122");
  assert.equal(current.cards.net.find(({ value }) => value === resolveChartCard(current, net))?.label, "Card");
  assert.deepEqual(buildChartSeries(current, gross), [{ startsOn: "2026-11-01", amountMinor: 2_500 }]);
  assert.deepEqual(buildChartSeries(current, net), [{ startsOn: "2026-11-01", amountMinor: 1_500 }]);
  const otherEnding = { ...gross, card: JSON.stringify(["Card", "0099"]) };
  assert.equal(resolveChartCard(current, otherEnding), otherEnding.card);
  assert.deepEqual(buildChartSeries(current, otherEnding), [{ startsOn: "2026-11-01", amountMinor: 1_000 }]);
  const unavailable = { ...gross, card: JSON.stringify([" Card ", "3344"]) };
  assert.equal(resolveChartCard(current, unavailable), unavailable.card);
  assert.deepEqual(buildChartSeries(current, unavailable), [{ startsOn: "2026-11-01", amountMinor: null }]);

  const titleEdit = { requestId: "00000000-0000-4000-8000-000000000003", type: "dashboard.save", payload: {
    expectedRevision: chart.id, charts: [gross, { ...net, title: "New title" }],
  } };
  // Workbook writes hash this exact serialized request for retry deduplication.
  const savedTitleEdit = { ...titleEdit, payload: {
    ...titleEdit.payload, charts: [saved[0], { ...saved[1], title: "New title" }],
  } };
  assert.equal(JSON.stringify(parseWorkbookEdit(titleEdit)), JSON.stringify(savedTitleEdit));
  assert.equal(JSON.stringify(loaded), JSON.stringify(saved));
});
