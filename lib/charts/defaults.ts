import type { ChartConfig } from "./config";
import { resolveChartRange } from "./ranges";

export function defaultCharts(today: string): ChartConfig[] {
  const presets = [
    ["Daily spending", "day", 14, "line"],
    ["Weekly spending", "week", 8, "line"],
    ["Monthly spending", "month", 12, "combo"],
    ["Yearly spending", "year", 5, "line"],
  ] as const;
  return presets.map(([title, period, count, kind], index) => {
    const relative = { count, unit: period };
    const bounds = { start: today, end: today, relative };
    return {
      id: `00000000-0000-4000-8000-00000000000${index + 1}`,
      title, metric: "gross", period, ...resolveChartRange(bounds, today)!, kind,
      cards: "all", showTotal: true, showSelectedTotal: false, relative,
    };
  });
}
