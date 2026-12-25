"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import type { ChartConfig } from "@/lib/charts/config";
import { defaultCharts } from "@/lib/charts/defaults";
import { buildPlotSeries } from "@/lib/charts/plot-series";
import { chartToday, resolveChartRange } from "@/lib/charts/ranges";
import type { ChartWorkspace } from "@/lib/charts/workspace";
import { parseChartConfigs, type WorkbookEdit } from "@/lib/workbook/schema";
import { SaveError, saveWorkbookEdit } from "@/lib/workbook/save";
import { ChartCard } from "./chart-card";
import styles from "./charts.module.css";

const MAX_CHARTS = 8;

type SaveRequest = Extract<WorkbookEdit, { type: "dashboard.save" }>;

function initialCharts({ dataset, layout, today }: ChartWorkspace): ChartConfig[] {
  if (layout?.revision) return layout.charts;
  return dataset ? defaultCharts(today) : [];
}

export function ChartBuilder({ workspace }: { workspace: ChartWorkspace }) {
  const { dataset, canSave } = workspace;
  const [editing, setEditing] = useState(false);
  const [today, setToday] = useState(workspace.today);
  useEffect(() => {
    const updateToday = () => setToday(chartToday());
    updateToday();
    const interval = window.setInterval(updateToday, 60_000);
    document.addEventListener("visibilitychange", updateToday);
    return () => {
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", updateToday);
    };
  }, []);
  const [charts, setCharts] = useState(() => initialCharts(workspace));
  const [baseline, setBaseline] = useState(() => workspace.layout?.revision ? workspace.layout : { revision: "", charts });
  const [pending, setPending] = useState<SaveRequest | null>(null);
  const [busy, setBusy] = useState(false);
  const [conflict, setConflict] = useState(false);
  const [message, setMessage] = useState("");
  const inFlight = useRef(false);

  const validated = canSave ? parseChartConfigs(charts) : null;
  const validRanges = canSave && dataset !== null && charts.every((chart) => {
    const range = resolveChartRange(chart, today);
    return range !== null && buildPlotSeries(dataset, { ...chart, ...range }) !== null;
  });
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
      { ...defaultCharts(today)[1], id: crypto.randomUUID(), title: "New chart" },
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
    <main className={`dashboard-frame ${styles.workspace}`}>
      <div className="dashboard__intro flex-wrap">
        <h1>Spending charts</h1>
        <div className={styles.headerActions}>
          <button className={styles.button} type="button" aria-pressed={editing} onClick={() => setEditing(!editing)}>{editing ? "Done editing" : "Edit layout"}</button>
          {editing && <>
            <button className={styles.button} type="button" onClick={addChart} disabled={!dataset || charts.length >= MAX_CHARTS}>Add chart</button>
            <button className={styles.button} type="button" disabled={!dataset} onClick={() => setCharts(defaultCharts(today))}>Restore default charts</button>
          </>}
          {canSave && (editing || hasChanges) && (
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
      {canSave && hasChanges && validated && validRanges && <p className={styles.sourceNote}>Unsaved layout changes.</p>}
      {canSave && (!validated || !validRanges) && <p className={styles.sourceNote}>Enter a title and valid timespan for each chart to save this layout.</p>}
      {message && <p className={styles.sourceNote} role="status">{message}</p>}
      {pending && <button className={styles.button} type="button" onClick={() => void submit(pending)} disabled={busy}>Retry save</button>}
      {conflict && <button className={styles.button} type="button" onClick={() => window.location.reload()}>Reload saved layout</button>}
      {editing && charts.length >= MAX_CHARTS && <p className={styles.sourceNote}>You can keep up to eight charts in a layout.</p>}
      {charts.length === 0 && (
        <p className={styles.notice}>{dataset ? "Choose Edit layout to add a chart or restore the default charts." : <>Chart data could not be loaded. <Link className="underline" href="/" prefetch={false}>Check your Google Sheets connection</Link>.</>}</p>
      )}
      <div className={styles.grid}>
        {charts.map((chart, index) => (
          <ChartCard chart={chart} dataset={dataset} today={today} editing={editing} key={chart.id} index={index} total={charts.length}
            onChange={updateChart} onMove={(direction) => moveChart(index, direction)}
            onRemove={() => setCharts((previous) => previous.filter(({ id }) => id !== chart.id))} />
        ))}
      </div>
    </main>
  );
}
