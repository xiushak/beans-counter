"use client";

import { useTheme } from "@/lib/themes/provider";
import { useEffect, useRef } from "react";
import { ChartInspector } from "@/lib/delights/contextual/chart-inspector";
import type { ChartConfig } from "@/lib/charts/config";
import type { PlotSeries } from "@/lib/charts/plot-series";
import { dateFromIso } from "@/lib/charts/series";
import styles from "./charts.module.css";
import paint from "./paint.module.css";

const currency = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 2 });
const dayFormat = new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeZone: "UTC" });
const monthFormat = new Intl.DateTimeFormat("en-US", { month: "short", year: "numeric", timeZone: "UTC" });
const shortDayFormat = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone: "UTC" });

function formatAmount(amountMinor: number) {
  return currency.format(amountMinor / 100);
}

function formatPeriod(day: string, period: ChartConfig["period"], short = false) {
  if (period === "year") return day.slice(0, 4);
  if (period === "month") return monthFormat.format(dateFromIso(day));
  const date = (short ? shortDayFormat : dayFormat).format(dateFromIso(day));
  return period === "week" && !short ? `Week of ${date}` : date;
}

function drawPlot(canvas: HTMLCanvasElement, series: PlotSeries[], chart: ChartConfig, min: number, max: number) {
  const ctx = canvas.getContext("2d");
  const { width, height } = canvas.getBoundingClientRect();
  if (!ctx || width === 0 || height === 0) return;

  const ratio = window.devicePixelRatio || 1;
  canvas.width = Math.round(width * ratio);
  canvas.height = Math.round(height * ratio);
  ctx.scale(ratio, ratio);
  const top = 8;
  const bottom = height - 28;
  const y = (amount: number) => bottom - (amount - min) / (max - min) * (bottom - top);
  const baseline = y(0);
  const theme = getComputedStyle(canvas);
  const wash = Number(theme.getPropertyValue("--chart-wash"));
  const ticks = Array.from({ length: 5 }, (_, index) => max - (max - min) * index / 4);
  for (const amount of new Set([...ticks, 0])) {
    ctx.beginPath();
    ctx.strokeStyle = theme.getPropertyValue(amount === 0 ? "--muted" : "--border");
    ctx.moveTo(0, y(amount));
    ctx.lineTo(width, y(amount));
    ctx.stroke();
  }

  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  const buckets = series[0].values;
  const step = width / buckets.length;
  const isBar = (item: PlotSeries) => chart.kind !== "line" && !(chart.kind === "combo" && item.total);
  const bars = series.filter(isBar);
  const groupWidth = Math.min(step * 0.76, bars.length * 28);
  const slotWidth = groupWidth / Math.max(bars.length, 1);
  for (const item of series) {
    ctx.fillStyle = item.color;
    ctx.strokeStyle = item.color;
    if (isBar(item)) {
      const offset = bars.indexOf(item);
      const barWidth = Math.max(0.25, slotWidth * 0.85);
      ctx.globalAlpha = 1 - 0.22 * wash;
      item.values.forEach(({ amountMinor }, index) => {
        if (amountMinor === null || amountMinor === 0) return;
        const point = y(amountMinor);
        const x = (index + 0.5) * step - groupWidth / 2 + offset * slotWidth;
        ctx.fillRect(x, baseline, barWidth, point - baseline);
        // Pool the pigment inside the value edge without changing the bar height.
        if (wash && barWidth >= 3) ctx.fillRect(x, point, barWidth, Math.max(-2, Math.min(2, baseline - point)));
      });
      ctx.globalAlpha = 1;
    } else {
      const lineWidth = item.total ? 2.5 : 1.6;
      ctx.setLineDash(item.id === "selected-total" ? [6, 4] : []);
      ctx.beginPath();
      let previousPoint = false;
      item.values.forEach(({ amountMinor }, index) => {
        if (amountMinor === null) { previousPoint = false; return; }
        const x = (index + 0.5) * step;
        if (previousPoint) ctx.lineTo(x, y(amountMinor));
        else ctx.moveTo(x, y(amountMinor));
        previousPoint = true;
      });
      if (wash) {
        ctx.globalAlpha = 0.14;
        ctx.lineWidth = lineWidth + 3;
        ctx.stroke();
        ctx.globalAlpha = 1;
      }
      ctx.lineWidth = lineWidth;
      ctx.stroke();
      ctx.setLineDash([]);
      const radius = Math.max(1, Math.min(step * 0.12, item.total ? 3.5 : 2.5));
      item.values.forEach(({ amountMinor }, index) => {
        if (amountMinor === null) return;
        ctx.beginPath();
        ctx.arc((index + 0.5) * step, y(amountMinor), radius, 0, Math.PI * 2);
        ctx.fill();
      });
    }
  }
  ctx.fillStyle = theme.getPropertyValue("--muted");
  ctx.font = "11px system-ui, sans-serif";
  ctx.textAlign = "center";
  const count = Math.max(1, Math.min(buckets.length, Math.floor(width / 90)));
  for (let tick = 0; tick < count; tick++) {
    const index = count === 1 ? Math.floor((buckets.length - 1) / 2) : Math.round(tick * (buckets.length - 1) / (count - 1));
    const label = formatPeriod(buckets[index].startsOn, chart.period, true);
    const half = ctx.measureText(label).width / 2;
    const x = Math.max(half, Math.min(width - half, (index + 0.5) * step));
    ctx.fillText(label, x, height - 6);
  }
}

function ReportCanvas({ series, chart, min, max }: {
  series: PlotSeries[];
  chart: ChartConfig;
  min: number;
  max: number;
}) {
  const theme = useTheme();
  const element = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = element.current;
    if (!canvas) return;
    const draw = () => drawPlot(canvas, series, chart, min, max);
    const observer = new ResizeObserver(draw);
    observer.observe(canvas);
    draw();
    return () => observer.disconnect();
  }, [series, chart, min, max, theme]);
  return <canvas className={styles.canvas} ref={element} aria-hidden="true" />;
}

export function ChartPlot({ chart, series }: { chart: ChartConfig; series: PlotSeries[] }) {
  if (series.length === 0) return <p className={styles.notice}>No series selected. Choose cards or totals in Edit layout.</p>;
  // Avoid argument-spread limits for large layouts with many cards.
  let min = 0;
  let max = 0;
  let recorded = false;
  for (const item of series) for (const { amountMinor } of item.values) {
    if (amountMinor === null) continue;
    recorded = true;
    min = Math.min(min, amountMinor);
    max = Math.max(max, amountMinor);
  }
  if (min === max) max = 100;
  const ticks = Array.from({ length: 5 }, (_, index) => max - (max - min) * index / 4);

  return (
    <ChartInspector>
      {recorded ? <figure className={styles.figure} aria-label={`${chart.title}: spending in USD. Exact amounts are in the data table below.`}>
        <div className={styles.plot}>
          <div className={styles.axis} aria-hidden="true">{ticks.map((value, index) => <span key={index}>{formatAmount(value)}</span>)}</div>
          <ReportCanvas chart={chart} series={series} min={min} max={max} />
        </div>
        <figcaption><span>{dayFormat.format(dateFromIso(chart.start))}</span><span>{dayFormat.format(dateFromIso(chart.end))}</span></figcaption>
      </figure> : <p className={styles.notice}>No recorded amounts for the selected series in this timespan.</p>}
      <ul className={styles.legend} aria-label="Chart series">
        {series.map(({ id, label, color, total }) => <li key={id}>
          <span className={paint.swatch} data-total={total} style={{ backgroundColor: color }} aria-hidden="true" />{label}
        </li>)}
      </ul>
      <details className={styles.dataDisclosure}>
        <summary>View data table</summary>
        <div className={styles.tableScroll} tabIndex={0} role="region" aria-label={`Data for ${chart.title || "Spending chart"}`}>
          <table>
            <caption className="sr-only">{chart.title || "Spending chart"} — recorded amounts by period in USD</caption>
            <thead><tr><th scope="col">Period</th>{series.map(({ id, label }) => <th scope="col" key={id}>{label}</th>)}</tr></thead>
            <tbody>
              {series[0].values.map(({ startsOn }, index) => <tr key={startsOn}>
                <th scope="row"><time dateTime={startsOn}>{formatPeriod(startsOn, chart.period)}</time></th>
                {series.map(({ id, values }) => <td key={id}>{values[index].amountMinor === null ? "No records" : formatAmount(values[index].amountMinor)}</td>)}
              </tr>)}
            </tbody>
          </table>
        </div>
      </details>
    </ChartInspector>
  );
}
