import { useState } from "react";
import type { ChartConfig } from "@/lib/charts/config";
import { resolveChartRange } from "@/lib/charts/ranges";
import styles from "./charts.module.css";

const units = { day: "days", week: "weeks", month: "months", year: "years" };

export function ChartTimespan({ chart, today, onChange }: {
  chart: ChartConfig;
  today: string;
  onChange: (chart: ChartConfig) => void;
}) {
  const [previous, setPrevious] = useState(chart.relative);
  function changeMode(rolling: boolean) {
    if (!rolling) {
      setPrevious(chart.relative);
      onChange({ ...chart, relative: undefined });
      return;
    }
    const count = { day: 14, week: 8, month: 12, year: 5 }[chart.period];
    const relative = previous ?? { count, unit: chart.period };
    const fixed = resolveChartRange(chart, today) ?? resolveChartRange({ ...chart, relative }, today);
    onChange({ ...chart, ...(fixed ?? { start: today, end: today }), relative });
  }

  return (
    <fieldset className={styles.timespan}>
      <legend className="sr-only">Timespan for {chart.title || "Untitled chart"}</legend>
      <label>
        <span>Timespan</span>
        <select value={chart.relative ? "relative" : "fixed"} onChange={(event) => changeMode(event.target.value === "relative")}>
          <option value="relative">Last…</option>
          <option value="fixed">Fixed dates</option>
        </select>
      </label>
      {chart.relative ? <>
        <label className={styles.countField}>
          <span>Last</span>
          <input aria-label="Number of periods" type="number" min={1} max={10000} step={1} required
            value={chart.relative.count || ""}
            onChange={(event) => onChange({ ...chart, relative: { ...chart.relative!, count: Number(event.target.value) } })} />
        </label>
        <label>
          <span>Unit</span>
          <select aria-label="Timespan unit" value={chart.relative.unit}
            onChange={(event) => onChange({ ...chart, relative: { ...chart.relative!, unit: event.target.value as NonNullable<ChartConfig["relative"]>["unit"] } })}>
            {Object.entries(units).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </label>
      </> : <>
        <label><span>From</span>
          <input type="date" required min="1900-01-01" max="2199-12-31" value={chart.start}
            onChange={(event) => onChange({ ...chart, start: event.target.value })} />
        </label>
        <label><span>Through</span>
          <input type="date" required min="1900-01-01" max="2199-12-31" value={chart.end}
            onChange={(event) => onChange({ ...chart, end: event.target.value })} />
        </label>
      </>}
      {chart.relative && <p className={styles.rangeHint}>Through today · Pacific time</p>}
    </fieldset>
  );
}
