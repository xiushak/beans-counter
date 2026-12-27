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
    [["Status", "Started UTC", "Updated UTC"], ["COMPLETE", "", new Date(now).toISOString()]],
  ] : await Promise.all([read("'Import Health'!A1:F2"), read("'Sync History'!E1:G1001")]);
  return { fixture, ...syncHealth(rows, history, now) };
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
  return <section className="report-panel" aria-label="Sync health">
    <h2>Sync health{fixture && " · Sample"} — {warnings.length ? "Check sync" : counts ? "Review needed" : "Up to date"}</h2>
    <p>{cards ?? "Unknown"} card · {venmo ?? "Unknown"} Venmo awaiting review
      {counts > 0 && " · Review these items below."}</p>
    {warnings.length > 0 && <ul>{warnings.map(w => <li key={w}>{w}</li>)}</ul>}
    <dl className="grid gap-3 sm:grid-cols-3">
      {Object.entries({ "Last attempt": attempt, "Last successful import": success, "Gmail through": coverage })
        .map(([label, value]) => <div key={label}><dt className="font-semibold">{label}</dt>
          <dd>{value ? date.format(value) + " ET" : "Unknown"}</dd></div>)}
    </dl>
  </section>;
}
