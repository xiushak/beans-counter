type Rows = readonly (readonly unknown[])[];
export const healthHeader = ["Attempt ms", "Success ms", "Coverage ms", "Import", "Review", "Enabled"];

export function syncHealth(rows: Rows, history: Rows, now: number) {
  const warnings: string[] = [];
  const row = healthHeader.every((label, i) => rows[0]?.[i] === label) ? rows[1] : undefined;
  const timestamp = (value: unknown) => typeof value === "number" && Number.isSafeInteger(value)
    && value > 0 && value <= now + 60_000 ? value : undefined;
  const attempt = timestamp(row?.[0]), success = timestamp(row?.[1]), coverage = timestamp(row?.[2]);
  const cutoff = now - 26 * 3_600_000;
  if (!attempt || typeof row?.[5] !== "boolean" || !["complete", "failed", "partial"].includes(String(row?.[3]))) {
    warnings.push("Import status unknown. Check Budget Sync → Last status.");
  }
  if (row?.[5] === false) warnings.push("Imports were paused at the last update.");
  if (row?.[3] === "failed") warnings.push("Import failed. Check Last status before rerunning.");
  if (row?.[3] === "partial") warnings.push("Import incomplete. Check coverage after the next run.");
  if (attempt && (!coverage || !success)) warnings.push("Successful import or Gmail coverage unknown.");
  if ([attempt, coverage, success].some(time => time && time < cutoff)) {
    warnings.push("Sync is stale. Check the scheduled trigger and Gmail coverage.");
  }
  if (row?.[4] === "failed") warnings.push("Gmail review failed. Use Retry review queue.");
  else if (row?.[4] === "partial") warnings.push("Gmail review has more items to process.");
  else if (row && row[4] !== "complete") warnings.push("Gmail review is deferred or unknown.");

  // The nightly exception task has its own clock and never advances Gmail coverage.
  const valid = ["Status", "Started UTC", "Updated UTC"].every((v, i) => history[0]?.[i] === v);
  const records = history.slice(1).filter(r => r.some(v => v != null && v !== "")).map(r => ({
    status: r[0],
    updated: typeof r[2] === "string" && /^\d{4}-\d{2}-\d{2}[T ]/.test(r[2])
      ? timestamp(Date.parse(r[2])) : undefined,
  }));
  // A malformed update may be newer than the last readable success.
  const latest = valid && history.length <= 1000 && records.every(r => r.updated)
    ? records.sort((a, b) => Number(b.updated) - Number(a.updated))[0] : undefined;
  if (!latest?.updated) warnings.push("Nightly review status unknown. Check Sync History.");
  else {
    const statuses = records.filter(r => r.updated === latest.updated).map(r => r.status);
    if (statuses.some(s => /FAIL|ERROR/i.test(String(s)))) warnings.push("Nightly review failed. Check Sync History.");
    else if (statuses.some(s => s !== "COMPLETE")) warnings.push("Nightly review incomplete. Check Sync History.");
    if (latest.updated < cutoff) warnings.push("Nightly review is stale. Check Sync History.");
  }
  return { attempt, success, coverage, warnings };
}
