"use client";

import { useEffect, useRef } from "react";
import type { ChartConfig } from "@/lib/charts/config";
import { dateFromIso, type ChartBucket } from "@/lib/charts/series";
import styles from "./charts.module.css";

const currency = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });
const dayFormat = new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeZone: "UTC" });
const monthFormat = new Intl.DateTimeFormat("en-US", { month: "long", year: "numeric", timeZone: "UTC" });

function formatAmount(amountMinor: number) {
  return currency.format(amountMinor / 100);
}

function formatPeriod(day: string, period: ChartConfig["period"]) {
  if (period === "year") return day.slice(0, 4);
  if (period === "month") return monthFormat.format(dateFromIso(day));
  const date = dayFormat.format(dateFromIso(day));
  return period === "week" ? `Week of ${date}` : date;
}

function drawPlot(canvas: HTMLCanvasElement, values: ChartBucket[], kind: "bar" | "line", min: number, max: number) {
  const ctx = canvas.getContext("2d");
  const { width, height } = canvas.getBoundingClientRect();
  if (!ctx || width === 0 || height === 0) return;

  const ratio = window.devicePixelRatio || 1;
  canvas.width = Math.round(width * ratio);
  canvas.height = Math.round(height * ratio);
  ctx.scale(ratio, ratio);

  const top = 6;
  const bottom = height - 6;
  const y = (amount: number) => bottom - (amount - min) / (max - min) * (bottom - top);
  const baseline = y(0);
  const theme = getComputedStyle(canvas);
  const seriesColor = theme.getPropertyValue("--charcoal");
  const refundColor = theme.getPropertyValue("--accent");

  for (const amount of [min, max, 0]) {
    ctx.beginPath();
    ctx.strokeStyle = theme.getPropertyValue(amount === 0 ? "--muted" : "--border");
    ctx.moveTo(0, y(amount));
    ctx.lineTo(width, y(amount));
    ctx.stroke();
  }

  const step = width / values.length;
  if (kind === "bar") {
    const barWidth = Math.max(0.5, Math.min(step * 0.66, 36));
    values.forEach(({ amountMinor }, index) => {
      if (amountMinor === null) return;
      const point = y(amountMinor);
      ctx.fillStyle = amountMinor < 0 ? refundColor : seriesColor;
      ctx.fillRect((index + 0.5) * step - barWidth / 2, Math.min(point, baseline),
        barWidth, Math.max(1, Math.abs(point - baseline)));
    });
    return;
  }

  ctx.strokeStyle = seriesColor;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  let previousPoint = false;
  values.forEach(({ amountMinor }, index) => {
    if (amountMinor === null) {
      previousPoint = false;
      return;
    }
    const x = (index + 0.5) * step;
    if (previousPoint) ctx.lineTo(x, y(amountMinor));
    else ctx.moveTo(x, y(amountMinor));
    previousPoint = true;
  });
  ctx.stroke();

  const radius = Math.max(1, Math.min(step * 0.14, 3));
  values.forEach(({ amountMinor }, index) => {
    if (amountMinor === null) return;
    ctx.beginPath();
    ctx.fillStyle = amountMinor < 0 ? refundColor : seriesColor;
    ctx.arc((index + 0.5) * step, y(amountMinor), radius, 0, Math.PI * 2);
    ctx.fill();
  });
}

function ReportCanvas({ values, kind, min, max }: {
  values: ChartBucket[];
  kind: "bar" | "line";
  min: number;
  max: number;
}) {
  const element = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = element.current;
    if (!canvas) return;
    const draw = () => drawPlot(canvas, values, kind, min, max);
    const observer = new ResizeObserver(draw);
    observer.observe(canvas);
    draw();
    return () => observer.disconnect();
  }, [values, kind, min, max]);

  return <canvas className={styles.canvas} ref={element} aria-hidden="true" />;
}

export function ChartPlot({ chart, values }: { chart: ChartConfig; values: ChartBucket[] }) {
  const amounts = values.flatMap(({ amountMinor }) => amountMinor === null ? [] : [amountMinor]);
  if (amounts.length === 0) {
    return <p className={styles.notice}>No recorded amounts in this date range.</p>;
  }

  const min = Math.min(0, ...amounts);
  const max = Math.max(0, ...amounts) || (min === 0 ? 100 : 0);

  return (
    <>
      <figure className={styles.figure} aria-hidden="true">
        <div className={styles.plot}>
          <div className={styles.axis}>
            <span>{formatAmount(max)}</span>
            <span>{formatAmount(min)}</span>
          </div>
          <ReportCanvas kind={chart.kind ?? "bar"} values={values} min={min} max={max} />
        </div>
        <figcaption><span>{dayFormat.format(dateFromIso(chart.start))}</span><span>{dayFormat.format(dateFromIso(chart.end))}</span></figcaption>
      </figure>
      <details className={styles.dataDisclosure}>
        <summary>View data table</summary>
        <table>
          <caption className="sr-only">{chart.title || "Spending chart"} — recorded amounts by period</caption>
          <thead><tr><th scope="col">Period</th><th scope="col">Amount</th></tr></thead>
          <tbody>
            {values.map(({ startsOn, amountMinor }) => (
              <tr key={startsOn}>
                <th scope="row"><time dateTime={startsOn}>{formatPeriod(startsOn, chart.period)}</time></th>
                <td>{amountMinor === null ? "No records" : formatAmount(amountMinor)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </>
  );
}
