import type { ChartConfig } from "./config";
import { buildChartSeries, chartBucketStarts, resolveChartCard, type ChartBucket, type ChartDataset } from "./series";

export type PlotSeries = {
  id: string;
  label: string;
  color: string;
  total: boolean;
  values: ChartBucket[];
};

const colors = ["#2776b9", "#17836c", "#b34d2d", "#8654af", "#917014", "#bc4676", "#557d32", "#4965ae"];

export function chartSelection(dataset: ChartDataset, chart: ChartConfig) {
  const legacy = resolveChartCard(dataset, chart);
  const cards = chart.cards === "all" ? dataset.cards[chart.metric].map(({ value }) => value)
    : chart.cards ?? (legacy ? [legacy] : []);
  return {
    cards: [...new Set(cards.map((card) => resolveChartCard(dataset, { ...chart, card })!))],
    showTotal: chart.showTotal ?? !legacy,
    showSelectedTotal: chart.showSelectedTotal ?? false,
  };
}

export function buildPlotSeries(dataset: ChartDataset, chart: ChartConfig): PlotSeries[] | null {
  const starts = chartBucketStarts(chart);
  if (!starts) return null;
  const selection = chartSelection(dataset, chart);
  const options = dataset.cards[chart.metric];
  const result: PlotSeries[] = [];
  const dailyLines = chart.period === "day" && chart.kind === "line";
  const dailyTotals = dailyLines || (chart.period === "day" && chart.kind === "combo");
  let hasAvailableCard = false;
  for (const card of selection.cards) {
    const values = buildChartSeries(dataset, { ...chart, card });
    if (!values) return null;
    const index = options.findIndex(({ value }) => value === card);
    if (index >= 0) {
      hasAvailableCard = true;
      if (dailyLines) fillIdleDays(values);
    }
    result.push({
      id: `card:${card}`, label: index < 0 ? `${card} (unavailable)` : options[index].label,
      color: colors[(index < 0 ? 0 : index) % colors.length], total: false, values,
    });
  }
  if (selection.showSelectedTotal) {
    const values: ChartBucket[] = starts.map((startsOn, index) => {
      let amountMinor: number | null = null;
      for (const series of result) {
        const value = series.values[index].amountMinor;
        if (value !== null) amountMinor = (amountMinor ?? 0) + value;
        if (amountMinor !== null && !Number.isSafeInteger(amountMinor)) return { startsOn, amountMinor: NaN };
      }
      return { startsOn, amountMinor };
    });
    if (values.some(({ amountMinor }) => Number.isNaN(amountMinor))) return null;
    if (dailyTotals && hasAvailableCard) fillIdleDays(values);
    result.push({ id: "selected-total", label: "Total — selected cards", color: "#995326", total: true, values });
  }
  if (selection.showTotal) {
    const values = buildChartSeries(dataset, { ...chart, card: undefined });
    if (!values) return null;
    if (dailyTotals) fillIdleDays(values);
    // Totals follow the individual cards in the legend; draw them last above bars.
    result.splice(selection.cards.length, 0, { id: "total", label: "Total — all cards", color: "#243e53", total: true, values });
  }
  return result;
}

function fillIdleDays(values: ChartBucket[]) {
  for (const bucket of values) bucket.amountMinor ??= 0;
}
