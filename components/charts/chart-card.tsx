import type { ChartConfig } from "@/lib/charts/config";
import { buildPlotSeries, chartSelection } from "@/lib/charts/plot-series";
import { resolveChartRange } from "@/lib/charts/ranges";
import { MAX_CHART_BUCKETS, type ChartDataset } from "@/lib/charts/series";
import { MAX_CATEGORY_LENGTH } from "@/lib/transactions/types";
import { ChartPlot } from "./chart-plot";
import { ChartTimespan } from "./chart-timespan";
import styles from "./charts.module.css";
import delightStyles from "@/lib/delights/contextual/contextual.module.css";

const periods = { day: "Daily", week: "Weekly", month: "Monthly", year: "Yearly" };

export function ChartCard({ chart, index, total, dataset, today, editing, onChange, onMove, onRemove }: {
  chart: ChartConfig;
  index: number;
  total: number;
  dataset: ChartDataset | null;
  today: string;
  editing: boolean;
  onChange: (chart: ChartConfig) => void;
  onMove: (direction: -1 | 1) => void;
  onRemove: () => void;
}) {
  const heading = chart.title.trim() || "Untitled chart";
  const range = resolveChartRange(chart, today);
  const effectiveChart = range ? { ...chart, ...range } : null;
  const series = dataset && effectiveChart ? buildPlotSeries(dataset, effectiveChart) : null;
  const selection = dataset ? chartSelection(dataset, chart) : { cards: [], showTotal: true, showSelectedTotal: false };
  const options = [...(dataset?.cards[chart.metric] ?? [])];
  for (const value of selection.cards) {
    if (!options.some((option) => option.value === value)) options.push({ value, label: `${value} (unavailable)` });
  }
  const categories = dataset?.categories.filter((category) => category.length <= MAX_CATEGORY_LENGTH) ?? [];
  if (chart.category && !categories.includes(chart.category)) categories.push(chart.category);

  function setSelection(patch: Partial<ChartConfig>) {
    onChange({ ...chart, card: undefined, cards: chart.cards ?? selection.cards,
      showTotal: selection.showTotal, showSelectedTotal: selection.showSelectedTotal, ...patch });
  }

  return (
    <section className={`${styles.card} ${delightStyles.chartScope}`} aria-labelledby={`chart-${chart.id}`}>
      <div className={styles.cardHeader}>
        <h2 id={`chart-${chart.id}`}>{heading}</h2>
        {editing && <div className={styles.cardActions}>
          <button className={styles.button} type="button" onClick={() => onMove(-1)} disabled={index === 0} aria-label={`Move ${heading} up`}>Move up</button>
          <button className={styles.button} type="button" onClick={() => onMove(1)} disabled={index === total - 1} aria-label={`Move ${heading} down`}>Move down</button>
          <button className={styles.button} type="button" onClick={onRemove} aria-label={`Remove ${heading}`}>Remove</button>
        </div>}
      </div>
      <p className={styles.subtitle}>{chart.metric === "gross" ? "Gross card charges" : "Net budget spending"} · USD{chart.category ? ` · ${chart.category}` : ""}</p>
      <ChartTimespan today={today} chart={chart} onChange={onChange} />
      {editing && <>
        <fieldset className={styles.settings}>
          <legend className="sr-only">Settings for {heading}</legend>
          <label className={styles.titleField}><span>Title</span>
            <input required value={chart.title} maxLength={80} onChange={(event) => onChange({ ...chart, title: event.target.value })} />
          </label>
          <label><span>Measure</span>
            <select value={chart.metric} onChange={(event) => {
              const metric = event.target.value as ChartConfig["metric"];
              onChange({ ...chart, metric, card: undefined, cards: "all", showTotal: selection.showTotal,
                showSelectedTotal: selection.showSelectedTotal, ...(metric === "gross" ? { category: undefined } : {}) });
            }}>
              <option value="gross">Gross card charges</option><option value="net">Net budget spending</option>
            </select>
          </label>
          <label><span>Chart type</span>
            <select value={chart.kind ?? "bar"} onChange={(event) => onChange({ ...chart, kind: event.target.value as ChartConfig["kind"] })}>
              <option value="bar">Bar</option><option value="line">Line</option><option value="combo">Card bars + total lines</option>
            </select>
          </label>
          <label><span>Group by</span>
            <select value={chart.period} onChange={(event) => onChange({ ...chart, period: event.target.value as ChartConfig["period"] })}>
              {Object.entries(periods).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </label>
          {chart.metric === "net" && <label><span>Category</span>
            <select value={chart.category ?? ""} onChange={(event) => onChange({ ...chart, category: event.target.value || undefined })}>
              <option value="">All categories</option>
              {categories.map((category) => <option value={category} key={category}>{category}</option>)}
            </select>
          </label>}
        </fieldset>
        <fieldset className={styles.cardChoices}>
          <legend>Cards to show{chart.metric === "gross" ? " (by ending)" : ""}</legend>
          <div className={styles.cardActions}>
            <button className={styles.button} type="button" onClick={() => setSelection({ cards: "all" })}>Select all</button>
            <button className={styles.button} type="button" onClick={() => setSelection({ cards: [] })}>Clear cards</button>
          </div>
          {options.map(({ value, label }) => <label key={value}>
            <input type="checkbox" checked={selection.cards.includes(value)} onChange={(event) => setSelection({
              cards: event.target.checked ? [...selection.cards, value] : selection.cards.filter((card) => card !== value),
            })} />{label}
          </label>)}
          {options.length === 0 && <p className={styles.rangeHint}>No cards available for this measure.</p>}
        </fieldset>
        <fieldset className={styles.cardChoices}>
          <legend>Totals to show</legend>
          <label><input type="checkbox" checked={selection.showTotal} onChange={(event) => setSelection({ showTotal: event.target.checked })} />Total — all cards</label>
          <label><input type="checkbox" checked={selection.showSelectedTotal} onChange={(event) => setSelection({ showSelectedTotal: event.target.checked })} />Total — selected cards</label>
        </fieldset>
      </>}
      {dataset ? (
        series && effectiveChart ? <ChartPlot chart={effectiveChart} series={series} /> :
          <p className={styles.notice} role="status">Choose a valid timespan with at most {MAX_CHART_BUCKETS} periods. Try a shorter range or a larger grouping in Edit layout.</p>
      ) : <p className={styles.notice}>Chart data is unavailable.</p>}
    </section>
  );
}
