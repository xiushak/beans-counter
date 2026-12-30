type Rows = readonly (readonly unknown[])[];
export const runHeader = ["Status", "Started UTC", "Updated UTC", "Last stage", "Gmail checked",
  "Categories set", "Venmo resolved", "Refunds linked"] as const;

export function reviewClock(value: unknown, now: number) {
  if (typeof value !== "string" || !/^\d{4}-\d\d-\d\d[T ]\d\d:\d\d(:\d\d(\.\d+)?)?(Z|[+-]\d\d:\d\d)?$/.test(value)) return;
  const time = Date.parse(value.replace(" ", "T") + (/(?:Z|[+-]\d\d:\d\d)$/.test(value) ? "" : "Z"));
  return Number.isFinite(time) && time > 0 && time <= now + 60_000 ? time : undefined;
}

function status(raw: unknown) {
  if (raw === "COMPLETE") return "Complete";
  if (typeof raw !== "string") return "Unknown";
  if (/FAIL|ERROR/i.test(raw)) return "Failed";
  if (/^(RUNNING|STARTED|IN_PROGRESS)$/i.test(raw)) return "In progress";
  return raw ? "Incomplete" : "Unknown";
}

function count(value: unknown) {
  const n = typeof value === "string" && /^\d+$/.test(value) ? Number(value) : value;
  return typeof n === "number" && n >= 0 && Number.isSafeInteger(n) ? n : undefined;
}

// Only return aggregate fields. Never render free-form stages, errors or Gmail content.
export function reviewHistory(rows: Rows, now: number) {
  if (!runHeader.every((label, i) => rows[0]?.[i] === label)) return;
  const runs = rows.slice(1).filter(row => row.some(v => v !== "" && v != null)).map(row => {
    const started = reviewClock(row[1], now);
    const updated = reviewClock(row[2], now);
    const seconds = started && updated && updated >= started ? Math.round((updated - started) / 1000) : undefined;
    return { status: status(row[0]), started, updated, seconds, categories: count(row[5]), venmo: count(row[6]), refunds: count(row[7]) };
  }).sort((a, b) => (b.updated ?? 0) - (a.updated ?? 0));
  return { runs, limited: rows.length > 1000, failed: runs.filter(r => r.status === "Failed").length,
    completed: runs.filter(r => r.status === "Complete").length };
}
export type ReviewHistory = NonNullable<ReturnType<typeof reviewHistory>>;
