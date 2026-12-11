"use client";

import { useState } from "react";
import { isUuid, parseChartConfigs, type ChartConfig, type CommandSummary } from "@/lib/commands/schema";
import { buildChartSeries, monthWindow, type ChartDataset } from "@/lib/charts/series";
import type { ChartWorkspace } from "@/lib/charts/workspace";
import { ChartPlot } from "./chart-plot";
import styles from "./charts.module.css";

const MAX_CHARTS = 8;
const periods = { day: "Daily", week: "Weekly", month: "Monthly", year: "Yearly" };
const dateLimits = { min: "1900-01-01", max: "2199-12-31" };

type SaveRequest = {
  requestId: string;
  type: "dashboard.save";
  payload: { expectedRevision: string; charts: ChartConfig[] };
};

function initialCharts({ dataset, layout }: ChartWorkspace): ChartConfig[] {
  if (layout && (layout.revision || layout.charts.length > 0)) return layout.charts;
  if (!dataset) return [];

  const period = monthWindow(dataset.month);
  return [
    { ...period, id: "00000000-0000-4000-8000-000000000001", title: "Gross card charges", metric: "gross", period: "week", kind: "bar" },
    { ...period, id: "00000000-0000-4000-8000-000000000002", title: "Net budget spending", metric: "net", period: "week", kind: "bar" },
  ];
}

function ChartCard({ chart, index, total, dataset, onChange, onMove, onRemove }: {
  chart: ChartConfig;
  index: number;
  total: number;
  dataset: ChartDataset | null;
  onChange: (chart: ChartConfig) => void;
  onMove: (direction: -1 | 1) => void;
  onRemove: () => void;
}) {
  const heading = chart.title.trim() || "Untitled chart";
  const series = dataset ? buildChartSeries(dataset, chart) : null;
  const categories = dataset?.categories.filter((category) => category.length <= 80) ?? [];
  if (chart.category && !categories.includes(chart.category)) categories.push(chart.category);

  return (
    <section className={styles.card} aria-labelledby={`chart-${chart.id}`}>
      <div className={styles.cardHeader}>
        <h2 id={`chart-${chart.id}`}>{heading}</h2>
        <div className={styles.cardActions}>
          <button className={styles.button} type="button" onClick={() => onMove(-1)} disabled={index === 0} aria-label={`Move ${heading} up`}>Move up</button>
          <button className={styles.button} type="button" onClick={() => onMove(1)} disabled={index === total - 1} aria-label={`Move ${heading} down`}>Move down</button>
          <button className={styles.button} type="button" onClick={onRemove} aria-label={`Remove ${heading}`}>Remove</button>
        </div>
      </div>
      <fieldset className={styles.settings}>
        <legend className="sr-only">Settings for {heading}</legend>
        <label className={styles.titleField}>
          <span>Title</span>
          <input required value={chart.title} maxLength={80} onChange={(event) => onChange({ ...chart, title: event.target.value })} />
        </label>
        <label>
          <span>Measure</span>
          <select value={chart.metric} onChange={(event) => {
            const metric = event.target.value as ChartConfig["metric"];
            onChange({ ...chart, metric, ...(metric === "gross" ? { category: undefined } : {}) });
          }}>
            <option value="gross">Gross card charges</option>
            <option value="net">Net budget spending</option>
          </select>
        </label>
        <label>
          <span>Chart type</span>
          <select value={chart.kind ?? "bar"} onChange={(event) => onChange({ ...chart, kind: event.target.value as ChartConfig["kind"] })}>
            <option value="bar">Bar</option>
            <option value="line">Line</option>
          </select>
        </label>
        <label>
          <span>Group by</span>
          <select value={chart.period} onChange={(event) => onChange({ ...chart, period: event.target.value as ChartConfig["period"] })}>
            {Object.entries(periods).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </label>
        <label>
          <span>From</span>
          <input type="date" required {...dateLimits} value={chart.start} onChange={(event) => onChange({ ...chart, start: event.target.value })} />
        </label>
        <label>
          <span>Through</span>
          <input type="date" required {...dateLimits} value={chart.end} onChange={(event) => onChange({ ...chart, end: event.target.value })} />
        </label>
        {chart.metric === "net" && (
          <label>
            <span>Category</span>
            <select value={chart.category ?? ""} onChange={(event) => onChange({ ...chart, category: event.target.value || undefined })}>
              <option value="">All categories</option>
              {categories.map((category) => <option value={category} key={category}>{category}</option>)}
            </select>
          </label>
        )}
      </fieldset>
      {dataset ? (
        series ? <ChartPlot chart={chart} values={series} /> :
          <p className={styles.notice} role="status">Choose a valid date range with at most 366 periods.</p>
      ) : <p className={styles.notice}>Chart data is unavailable.</p>}
    </section>
  );
}

export function ChartBuilder({ workspace, canSave }: { workspace: ChartWorkspace; canSave: boolean }) {
  const { dataset } = workspace;
  const [charts, setCharts] = useState(() => initialCharts(workspace));
  const [baseline, setBaseline] = useState(() => workspace.layout ?? { revision: "", charts: [] });
  const [pending, setPending] = useState<SaveRequest | null>(null);
  const [busy, setBusy] = useState(false);
  const [canRetry, setCanRetry] = useState(false);
  const [conflict, setConflict] = useState(false);
  const [message, setMessage] = useState("");

  const validated = parseChartConfigs(charts);
  const validRanges = !dataset || charts.every((chart) => buildChartSeries(dataset, chart) !== null);
  const hasChanges = validated && JSON.stringify(validated) !== JSON.stringify(baseline.charts);

  function updateChart(chart: ChartConfig) {
    setCharts((previous) => previous.map((entry) => entry.id === chart.id ? chart : entry));
  }

  function moveChart(index: number, direction: -1 | 1) {
    setCharts((previous) => {
      if (!previous[index + direction]) return previous;
      const reordered = previous.slice();
      [reordered[index], reordered[index + direction]] = [reordered[index + direction], reordered[index]];
      return reordered;
    });
  }

  function addChart() {
    if (!dataset) return;
    setCharts((previous) => previous.length >= MAX_CHARTS ? previous : [
      ...previous,
      { ...monthWindow(dataset.month), id: crypto.randomUUID(), title: "New chart", metric: "gross", period: "week", kind: "bar" },
    ]);
  }

  async function submit(request: SaveRequest) {
    setPending(request);
    setBusy(true);
    setCanRetry(false);
    setMessage("Submitting layout…");
    try {
      const response = await fetch("/api/v1/commands", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(request),
        cache: "no-store",
      });
      if (response.ok) {
        setMessage("Layout queued. Check status after the next processing run.");
      } else if (response.status < 500) {
        setPending(null);
        setMessage("The layout could not be queued. Check your session and try again.");
      } else {
        throw new Error("Save confirmation unavailable");
      }
    } catch {
      setCanRetry(true);
      setMessage("The save was not confirmed. Check status or retry the same submission.");
    } finally {
      setBusy(false);
    }
  }

  async function checkStatus() {
    if (!pending) return;
    setBusy(true);
    try {
      const response = await fetch(`/api/v1/commands?id=${encodeURIComponent(pending.requestId)}`, { cache: "no-store" });
      if (!response.ok) throw new Error("Command status unavailable");
      const { commands } = await response.json() as { commands: CommandSummary[] };
      const command = commands.find(({ id, type }) => id === pending.requestId && type === pending.type);
      if (!command) {
        setCanRetry(true);
        setMessage("The save is not in the inbox yet. You can retry the same submission.");
      } else if (command.status === "conflict") {
        setPending(null);
        setConflict(true);
        setMessage("The saved layout changed. Reload it before saving again.");
      } else if (command.status === "failed") {
        setPending(null);
        setMessage("The workbook did not save this layout. Your changes are still here.");
      } else if (command.status === "completed") {
        const result = command.result as { revision?: unknown } | undefined;
        if (isUuid(result?.revision)) {
          setBaseline({ revision: result.revision, charts: pending.payload.charts });
          setMessage("Layout saved.");
          setPending(null);
        } else {
          setPending(null);
          setConflict(true);
          setMessage("The save completed. Reload the layout to get its latest revision.");
        }
      } else {
        setCanRetry(false);
        setMessage(command.status === "running" ? "The workbook is saving your layout." : "Layout queued. Check again after the next processing run.");
      }
    } catch {
      setMessage("Save status is temporarily unavailable. Try checking again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className={styles.workspace}>
      <div className={styles.header}>
        <h1>Spending charts</h1>
        <div className={styles.headerActions}>
          <button className={styles.button} type="button" onClick={addChart} disabled={!dataset || charts.length >= MAX_CHARTS}>Add chart</button>
          {canSave && (
            <button className={`${styles.button} ${styles.primary}`} type="button"
              disabled={!validated || !validRanges || !hasChanges || !!pending || conflict || busy}
              onClick={() => {
                if (!validated) return;
                void submit({ requestId: crypto.randomUUID(), type: "dashboard.save", payload: { expectedRevision: baseline.revision, charts: validated } });
              }}>
              Save layout
            </button>
          )}
        </div>
      </div>
      {!canSave && (
        <p className={styles.sourceNote}>{workspace.source === "fixture" ? "Sample data. Layout changes are temporary." : "Layout saving is unavailable. You can still explore charts here."}</p>
      )}
      {canSave && !validated && <p className={styles.sourceNote}>Enter a title and valid dates for each chart to save your layout.</p>}
      {message && <p className={styles.sourceNote} role="status">{message}</p>}
      {pending && (
        <div className={styles.saveActions}>
          <button className={styles.button} type="button" onClick={() => void checkStatus()} disabled={busy}>Check save status</button>
          {canRetry && <button className={styles.button} type="button" onClick={() => void submit(pending)} disabled={busy}>Retry save</button>}
        </div>
      )}
      {conflict && <button className={styles.button} type="button" onClick={() => window.location.reload()}>Reload saved layout</button>}
      {charts.length >= MAX_CHARTS && <p className={styles.sourceNote}>You can keep up to eight charts in a layout.</p>}
      {charts.length === 0 && (
        <p className={styles.notice}>{dataset ? "Add a chart to explore your spending over time." : "Chart data could not be loaded. Reload the page to try again."}</p>
      )}
      <div className={styles.grid}>
        {charts.map((chart, index) => (
          <ChartCard chart={chart} dataset={dataset} key={chart.id} index={index} total={charts.length}
            onChange={updateChart} onMove={(direction) => moveChart(index, direction)}
            onRemove={() => setCharts((previous) => previous.filter(({ id }) => id !== chart.id))} />
        ))}
      </div>
    </main>
  );
}
