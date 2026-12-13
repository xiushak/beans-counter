import { isIsoDay } from "../reports/date-filters";
import type { ChartConfig } from "./config";

export const MAX_CHART_BUCKETS = 366;

export type ChartDay = {
  date: string;
  gross: number | null;
  net: number | null;
  grossByCard: { card: string; amountMinor: number }[];
  netByCard: { card: string; category: string; amountMinor: number }[];
  categories: { name: string; amountMinor: number }[];
};

export type ChartDataset = {
  month: string;
  days: ChartDay[];
  categories: string[];
  cards: Record<ChartConfig["metric"], { value: string; label: string }[]>;
};

export type ChartBucket = { startsOn: string; amountMinor: number | null };

export function dateFromIso(day: string) {
  return new Date(`${day}T00:00:00Z`);
}

function isoDay(date: Date) {
  return date.toISOString().slice(0, 10);
}

function bucketStart(day: string, period: ChartConfig["period"]): string {
  if (period === "day") return day;
  if (period === "month") return `${day.slice(0, 7)}-01`;
  if (period === "year") return `${day.slice(0, 4)}-01-01`;

  const date = dateFromIso(day);
  date.setUTCDate(date.getUTCDate() - (date.getUTCDay() + 6) % 7);
  return isoDay(date);
}

function nextBucket(day: string, period: ChartConfig["period"]): string {
  const date = dateFromIso(day);
  switch (period) {
    case "day": date.setUTCDate(date.getUTCDate() + 1); break;
    case "week": date.setUTCDate(date.getUTCDate() + 7); break;
    case "month": date.setUTCMonth(date.getUTCMonth() + 1); break;
    case "year": date.setUTCFullYear(date.getUTCFullYear() + 1); break;
  }
  return isoDay(date);
}

export function monthWindow(month: string) {
  const start = `${month}-01`;
  const date = dateFromIso(start);
  date.setUTCMonth(date.getUTCMonth() + 1, 0);
  return { start, end: isoDay(date) };
}

export function addMinor(left: number | null, right: number): number {
  const amount = (left ?? 0) + right;
  if (!Number.isSafeInteger(amount)) throw new Error("Report amount exceeds safe precision");
  return amount;
}

export function chartBucketStarts({ start, end, period }: Pick<ChartConfig, "start" | "end" | "period">): string[] | null {
  if (!isIsoDay(start) || !isIsoDay(end) || start > end) return null;

  const first = bucketStart(start, period);
  const last = bucketStart(end, period);
  const buckets: string[] = [];

  for (let bucket = first; buckets.length < MAX_CHART_BUCKETS; bucket = nextBucket(bucket, period)) {
    buckets.push(bucket);
    if (bucket === last) return buckets;
  }
  return null;
}

export function resolveChartCard(dataset: ChartDataset, { card, metric }: ChartConfig): string | undefined {
  const options = dataset.cards[metric];
  if (!card || options.some(({ value }) => value === card)) return card;

  let candidate = card.trim();
  if (metric === "gross") {
    try {
      const parts: unknown = JSON.parse(card);
      if (!Array.isArray(parts) || parts.length !== 2) return card;
      const [name, ending] = parts;
      if (typeof name !== "string" || typeof ending !== "string") return card;
      candidate = JSON.stringify([name.trim(), ending]);
    } catch {
      return card;
    }
  }
  return options.some(({ value }) => value === candidate) ? candidate : card;
}

export function buildChartSeries(dataset: ChartDataset, chart: ChartConfig): ChartBucket[] | null {
  const buckets = chartBucketStarts(chart);
  if (!buckets) return null;
  const totals = new Map<string, number | null>(buckets.map((bucket) => [bucket, null]));
  const card = resolveChartCard(dataset, chart);

  for (const day of dataset.days) {
    if (day.date < chart.start || day.date > chart.end) continue;

    let amount = day[chart.metric];
    if (chart.metric === "gross" && card) {
      amount = day.grossByCard.find((entry) => entry.card === card)?.amountMinor ?? null;
    } else if (chart.metric === "net" && card) {
      amount = null;
      for (const entry of day.netByCard) {
        if (entry.card === card && (!chart.category || entry.category === chart.category)) {
          const subtotal: number = (amount ?? 0) + entry.amountMinor;
          if (!Number.isSafeInteger(subtotal)) return null;
          amount = subtotal;
        }
      }
    } else if (chart.metric === "net" && chart.category) {
      amount = day.categories.find(({ name }) => name === chart.category)?.amountMinor ?? null;
    }
    if (amount === null) continue;

    const bucket = bucketStart(day.date, chart.period);
    const total = (totals.get(bucket) ?? 0) + amount;
    if (!Number.isSafeInteger(total)) return null;
    totals.set(bucket, total);
  }

  return Array.from(totals, ([startsOn, amountMinor]) => ({ startsOn, amountMinor }));
}
