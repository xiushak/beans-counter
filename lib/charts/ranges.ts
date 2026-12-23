import { isIsoDay } from "../reports/date-filters";
import type { ChartConfig } from "./config";
import { dateFromIso } from "./series";

export function chartToday(now = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Los_Angeles", year: "numeric", month: "2-digit", day: "2-digit",
  }).formatToParts(now);
  const value = (type: string) => parts.find((part) => part.type === type)!.value;
  return `${value("year")}-${value("month")}-${value("day")}`;
}

export function resolveChartRange(chart: Pick<ChartConfig, "start" | "end" | "relative">, today: string): { start: string; end: string } | null {
  if (!chart.relative) {
    return isIsoDay(chart.start) && isIsoDay(chart.end) && chart.start <= chart.end
      ? { start: chart.start, end: chart.end } : null;
  }
  const { count, unit } = chart.relative;
  if (!isIsoDay(today) || !Number.isInteger(count) || count < 1 || count > 10_000) return null;
  const date = dateFromIso(today);
  if (unit === "day" || unit === "week") {
    date.setUTCDate(date.getUTCDate() - count * (unit === "week" ? 7 : 1) + 1);
  } else if (unit === "month" || unit === "year") {
    const day = date.getUTCDate();
    date.setUTCDate(1);
    date.setUTCMonth(date.getUTCMonth() - count * (unit === "year" ? 12 : 1));
    const lastDay = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0)).getUTCDate();
    date.setUTCDate(Math.min(day, lastDay) + 1);
  } else return null;
  const start = date.toISOString().slice(0, 10);
  return isIsoDay(start) && start <= today ? { start, end: today } : null;
}
