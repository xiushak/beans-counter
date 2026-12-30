import { reviewHistory, runHeader } from "@/lib/review/history";
import { RunHistory } from "./run-history";
import { getOwnerWorkbookSource } from "@/lib/reports/owner-source";
import { readReportRanges } from "@/lib/sheets/client";
import { healthHeader, syncHealth } from "@/lib/review/health";
import type { ReviewQueue } from "@/lib/review/queue";

const date = new Intl.DateTimeFormat("en-US", {
  dateStyle: "medium", timeStyle: "short", timeZone: "America/New_York",
});

async function loadOwnerHealth() {
  const source = await getOwnerWorkbookSource();
  if (source.kind === "signed-out") return null;
  const now = Date.now();
  async function read(range: string) {
    if (source.kind !== "sheets") return [];
    const result = await readReportRanges([range], source.accessToken);
    return result.ok ? result.ranges[0] : [];
  }
  const fixture = source.kind === "fixture";
  const [rows, history] = fixture ? [
    [healthHeader, [now, now, now, "complete", "complete", true]],
    [runHeader, ["COMPLETE", new Date(now - 93000).toISOString(), new Date(now).toISOString(), "", "", 6, 1, 2],
      ["FAILED", "", new Date(now - 86_400_000).toISOString()]],
  ] : await Promise.all([read("'Import Health'!A1:F2"), read("'Sync History'!E1:L1001")]);
  return { fixture, history: reviewHistory(history, now), ...syncHealth(rows, history, now) };
}

export async function SyncHealth({ queue }: { queue: ReviewQueue }) {
  const health = await loadOwnerHealth();
  if (!health) return null;
  const { attempt, success, coverage, warnings, fixture } = health;
  const cards = queue.status === "ready" && (fixture || queue.decisionHistory === "available")
    ? queue.items.filter(item => !item.recordedDecision).length : undefined;
  const venmo = fixture ? 0 : queue.venmo?.items.length;
  if (cards === undefined || venmo === undefined) warnings.push("Some counts are unavailable. Check workbook access.");
  const counts = [cards, venmo].reduce<number>((sum, n) => sum + (n ?? 0), 0);
  return <section id="sync-health" className="report-panel grid gap-3" aria-label="Sync health">
    <h2>Sync health{fixture && " · Sample"} — {warnings.length ? "Check sync" : counts ? "Review needed" : "Sync current"}</h2>
    <p>{cards ?? "Unknown"} card · {venmo ?? "Unknown"} Venmo awaiting review
      {counts > 0 && " · Review these items below."}</p>
    {warnings.length > 0 && <ul>{warnings.map(w => <li key={w}>{w}</li>)}</ul>}
    <dl className="grid gap-3 sm:grid-cols-3">
      {Object.entries({ "Last attempt": attempt, "Last successful import": success, "Gmail through": coverage })
        .map(([label, value]) => <div key={label}><dt className="font-semibold">{label}</dt>
          <dd>{value ? date.format(value) + " ET" : "Unknown"}</dd></div>)}
    </dl>
    <details>
      <summary className="cursor-pointer font-semibold">Sync history · nightly reviews</summary>
      <p className="mt-2 text-sm">The importer publishes only its latest snapshot above. Each run below is a separate nightly review.</p>
      <RunHistory history={health.history} />
    </details>
  </section>;
}
