import assert from "node:assert/strict";
import test from "node:test";
import type { ChartConfig } from "./config";
import type { ChartDataset } from "./series";
import { defaultCharts } from "./defaults";
import { buildPlotSeries } from "./plot-series";
import { chartToday, resolveChartRange } from "./ranges";
import { parseChartConfigs } from "../workbook/schema";

const chart: ChartConfig = {
  id: "00000000-0000-4000-8000-000000000001", title: "Spending", metric: "gross",
  period: "day", start: "2026-12-01", end: "2026-12-02",
};
const dataset: ChartDataset = {
  month: "2026-12", categories: ["Food"],
  cards: { gross: [{ value: "A", label: "A" }, { value: "B", label: "B" }], net: [{ value: "A", label: "A" }, { value: "B", label: "B" }] },
  days: [
    { date: "2026-12-01", gross: 600, net: 450,
      grossByCard: [{ card: "A", amountMinor: 100 }, { card: "B", amountMinor: 200 }],
      netByCard: [{ card: "A", category: "Food", amountMinor: -50 }, { card: "B", category: "Food", amountMinor: 200 }], categories: [{ name: "Food", amountMinor: 150 }] },
    { date: "2026-12-02", gross: 0, net: 0, grossByCard: [{ card: "A", amountMinor: 0 }], netByCard: [{ card: "A", category: "Food", amountMinor: 0 }], categories: [{ name: "Food", amountMinor: 0 }] },
  ],
};

test("rolling intervals include today and clamp calendar month/year boundaries", () => {
  const cases = [
    ["2026-12-22", 14, "day", "2026-12-09"],
    ["2026-12-22", 8, "week", "2026-10-28"],
    ["2026-03-31", 1, "month", "2026-03-01"],
    ["2024-03-31", 1, "month", "2024-03-01"],
    ["2024-02-29", 1, "year", "2023-03-01"],
    ["2026-12-22", 12, "month", "2025-12-23"],
    ["2026-12-22", 5, "year", "2021-12-23"],
    ["2026-01-01", 1, "day", "2026-01-01"],
  ] as const;
  for (const [today, count, unit, start] of cases) {
    assert.deepEqual(resolveChartRange({ ...chart, relative: { count, unit } }, today), { start, end: today });
  }
  assert.deepEqual(resolveChartRange(chart, "2027-01-01"), { start: "2026-12-01", end: "2026-12-02" });
  for (const count of [0, -1, 1.5, Infinity, 100_000]) {
    assert.equal(resolveChartRange({ ...chart, relative: { count, unit: "day" } }, "2026-12-22"), null);
  }
  assert.equal(resolveChartRange({ ...chart, relative: { count: 5, unit: "year" } }, "1901-01-01"), null);
  assert.equal(resolveChartRange({ ...chart, end: "2026-02-30" }, "2026-12-22"), null);
  assert.equal(chartToday(new Date("2026-12-23T07:59:00Z")), "2026-12-22");
  assert.equal(chartToday(new Date("2026-12-23T08:00:00Z")), "2026-12-23");
});

test("default charts round-trip and resolve into renderable ranges", () => {
  const defaults = defaultCharts("2026-12-22");
  assert.equal(defaults.length, 4);
  assert.equal(new Set(defaults.map(({ id }) => id)).size, 4);
  assert.deepEqual(parseChartConfigs(defaults), defaults);
  for (const config of defaults) {
    const range = resolveChartRange(config, "2026-12-22");
    assert(range);
    const result = buildPlotSeries(dataset, { ...config, ...range });
    assert(result);
    assert.equal(result.length, 3);
    assert.ok(result[0].values.length > 0 && result[0].values.length <= 366);
  }
});

test("all-card totals and selected-card totals remain distinct", () => {
  const result = buildPlotSeries(dataset, { ...chart, cards: ["A"], showTotal: true, showSelectedTotal: true });
  assert(result);
  assert.deepEqual(result.map(({ id, values }) => [id, values.map(({ amountMinor }) => amountMinor)]), [
    ["card:A", [100, 0]], ["total", [600, 0]], ["selected-total", [100, 0]],
  ]);
  const both = buildPlotSeries(dataset, { ...chart, cards: "all", showTotal: false, showSelectedTotal: true });
  assert.equal(both?.at(-1)?.values[0].amountMinor, 300);
  assert.equal(result[0].color, both?.[0].color);
});

test("selected net totals preserve refunds, category filters and missing buckets", () => {
  const result = buildPlotSeries(dataset, { ...chart, metric: "net", category: "Food", cards: ["A"], showTotal: true, showSelectedTotal: true, end: "2026-12-03" });
  assert(result);
  assert.deepEqual(result.map(({ values }) => values.map(({ amountMinor }) => amountMinor)), [
    [-50, 0, null], [150, 0, null], [-50, 0, null],
  ]);
});

test("empty, unavailable and legacy selections never expand silently", () => {
  assert.deepEqual(buildPlotSeries(dataset, { ...chart, cards: [], showTotal: false }), []);
  assert.deepEqual(buildPlotSeries(dataset, { ...chart, cards: [], showTotal: false, showSelectedTotal: true })?.[0].values.map(({ amountMinor }) => amountMinor), [null, null]);
  const missing = buildPlotSeries(dataset, { ...chart, cards: ["Missing"], showTotal: false });
  assert.equal(missing?.length, 1);
  assert.match(missing![0].label, /unavailable/i);
  assert.equal(missing![0].values[0].amountMinor, null);
  assert.equal(buildPlotSeries(dataset, chart)?.[0].id, "total");
  assert.deepEqual(buildPlotSeries(dataset, { ...chart, card: "A" })?.map(({ id }) => id), ["card:A"]);
  assert.equal(buildPlotSeries(dataset, { ...chart, end: "2028-01-01" }), null);
});

test("selected totals reject unsafe sums", () => {
  const unsafe: ChartDataset = { ...dataset, days: [{ ...dataset.days[0], grossByCard: [
    { card: "A", amountMinor: Number.MAX_SAFE_INTEGER }, { card: "B", amountMinor: 1 },
  ] }] };
  assert.equal(buildPlotSeries(unsafe, { ...chart, cards: "all", showTotal: false, showSelectedTotal: true }), null);
});

test("daily lines drop to zero on idle days while unavailable cards stay empty", () => {
  const result = buildPlotSeries(dataset, {
    ...chart, kind: "line", metric: "net", cards: ["A", "B", "Missing"],
    showTotal: true, showSelectedTotal: true, end: "2026-12-03",
  });
  assert.deepEqual(result?.map(({ values }) => values.map(({ amountMinor }) => amountMinor)), [
    [-50, 0, 0], [200, 0, 0], [null, null, null], [450, 0, 0], [150, 0, 0],
  ]);
});
