"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import type { ChartConfig } from "@/lib/charts/config";
import { buildChartSeries, MAX_CHART_BUCKETS, monthWindow, resolveChartCard, type ChartDataset } from "@/lib/charts/series";
import type { ChartWorkspace } from "@/lib/charts/workspace";
import { MAX_CATEGORY_LENGTH } from "@/lib/transactions/types";
import { parseChartConfigs, type WorkbookEdit } from "@/lib/workbook/schema";
import { SaveError, saveWorkbookEdit } from "@/lib/workbook/save";
import { ChartPlot } from "./chart-plot";
import styles from "./charts.module.css";

const MAX_CHARTS = 8;
const periods = { day: "Daily", week: "Weekly", month: "Monthly", year: "Yearly" };
const dateLimits = { min: "1900-01-01", max: "2199-12-31" };

type SaveRequest = Extract<WorkbookEdit, { type: "dashboard.save" }>;

function initialCharts({ dataset, layout }: ChartWorkspace): ChartConfig[] {
  if (layout?.revision) return layout.charts;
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
  // Resolve older card keys for display while keeping the saved configuration intact.
  const selectedCard = dataset ? resolveChartCard(dataset, chart) : chart.card;
  const categories = dataset?.categories.filter((category) => category.length <= MAX_CATEGORY_LENGTH) ?? [];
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
            onChange({ ...chart, metric, card: undefined, ...(metric === "gross" ? { category: undefined } : {}) });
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
        <label>
          <span>{chart.metric === "gross" ? "Card and ending" : "Card name"}</span>
          <select value={selectedCard ?? ""} onChange={(event) => onChange({ ...chart, card: event.target.value || undefined })}>
            <option value="">All cards</option>
            {selectedCard && !dataset?.cards[chart.metric].some(({ value }) => value === selectedCard) &&
              <option value={selectedCard}>Previously selected card (unavailable)</option>}
            {dataset?.cards[chart.metric].map(({ value, label }) => <option key={value} value={value}>{label}</option>)}
          </select>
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
          <p className={styles.notice} role="status">Choose a valid date range with at most {MAX_CHART_BUCKETS} periods.</p>
      ) : <p className={styles.notice}>Chart data is unavailable.</p>}
    </section>
  );
}

export function ChartBuilder({ workspace }: { workspace: ChartWorkspace }) {
  const { dataset, canSave } = workspace;
  const [charts, setCharts] = useState(() => initialCharts(workspace));
  const [baseline, setBaseline] = useState(() => workspace.layout ?? { revision: "", charts: [] });
  const [pending, setPending] = useState<SaveRequest | null>(null);
  const [busy, setBusy] = useState(false);
  const [conflict, setConflict] = useState(false);
  const [message, setMessage] = useState("");
  const inFlight = useRef(false);

  const validated = canSave ? parseChartConfigs(charts) : null;
  const validRanges = dataset !== null && charts.every((chart) => buildChartSeries(dataset, chart) !== null);
  const hasChanges = validated !== null && JSON.stringify(validated) !== JSON.stringify(baseline.charts);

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
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    setMessage("Saving layout…");
    try {
      await saveWorkbookEdit(request);
      setBaseline({ revision: request.requestId, charts: request.payload.charts });
      setPending(null);
      setMessage("Layout saved.");
    } catch (error) {
      if (error instanceof SaveError && error.status < 500) {
        setPending(null);
        if (error.status === 409) setConflict(true);
        setMessage(error.message);
      } else {
        setPending(request);
        setMessage(error instanceof SaveError ? error.message : "The save was not confirmed. Retry the same layout.");
      }
    } finally {
      inFlight.current = false;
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
              disabled={!hasChanges || !validRanges || busy || pending !== null || conflict}
              onClick={() => {
                if (!validated) return;
                void submit({
                  requestId: crypto.randomUUID(),
                  type: "dashboard.save",
                  payload: { expectedRevision: baseline.revision, charts: validated },
                });
              }}>
              Save layout
            </button>
          )}
        </div>
      </div>
      {dataset && !canSave && <p className={styles.sourceNote}>
        {workspace.source === "fixture" ? "Sample data. Chart changes are temporary." : <>
          Chart changes are temporary. <Link className="underline" href="/settings" prefetch={false}>Check layout saving setup</Link>.
        </>}
      </p>}
      {canSave && (!validated || !validRanges) && <p className={styles.sourceNote}>Enter a title and valid date range for each chart to save this layout.</p>}
      {message && <p className={styles.sourceNote} role="status">{message}</p>}
      {pending && <button className={styles.button} type="button" onClick={() => void submit(pending)} disabled={busy}>Retry save</button>}
      {conflict && <button className={styles.button} type="button" onClick={() => window.location.reload()}>Reload saved layout</button>}
      {charts.length >= MAX_CHARTS && <p className={styles.sourceNote}>You can keep up to eight charts in a layout.</p>}
      {charts.length === 0 && (
        <p className={styles.notice}>{dataset ? "Add a chart to explore your spending over time." : <>Chart data could not be loaded. <Link className="underline" href="/" prefetch={false}>Check your Google Sheets connection</Link>.</>}</p>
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
