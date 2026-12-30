"use client";

import { useState } from "react";
import type { ReviewHistory } from "@/lib/review/history";

const date = new Intl.DateTimeFormat("en-US", {
  dateStyle: "medium", timeStyle: "short", timeZone: "America/New_York",
});

export function RunHistory({ history }: { history?: ReviewHistory }) {
  const [exceptions, setExceptions] = useState(false);
  const [limit, setLimit] = useState(8);
  if (!history?.runs.length) return <p>{history ? "No nightly reviews recorded." : "Nightly review history unavailable."}</p>;
  const rows = history.runs.filter(r => !exceptions || r.status !== "Complete");
  return <div className="mt-3 grid gap-3">
    <p>{history.runs.length} recorded · {history.completed} complete · {history.failed} failed · {history.runs.length - history.completed - history.failed} other</p>
    {history.limited && <p role="status">Only the first 1,000 review records are available. Newer runs may be missing.</p>}
    <label className="flex items-center gap-2">
      <input type="checkbox" checked={exceptions} onChange={e => { setExceptions(e.target.checked); setLimit(8); }} />
      Show only runs needing attention
    </label>
    <ol className="grid gap-2">
      {rows.slice(0, limit).map((run, i) => <li key={i} className="border-t border-[var(--border)] py-3">
        <div className="flex flex-wrap justify-between gap-x-3">
          <strong>{run.status}</strong>
          <span>{run.updated ? "Updated " + date.format(run.updated) + " ET" : "Update time unknown"}</span>
        </div>
        <div className="text-sm">{run.started ? "Started " + date.format(run.started) + " ET" : "Start unknown"}
          {run.seconds !== undefined && " · " + Math.floor(run.seconds / 60) + "m " + run.seconds % 60 + "s to last update"}</div>
        <p className="mt-1 text-sm">Categories set {run.categories ?? "—"} · Venmo resolved {run.venmo ?? "—"} · Refunds linked {run.refunds ?? "—"}</p>
      </li>)}
    </ol>
    {!rows.length && <p>No exceptions in these runs.</p>}
    {rows.length > limit && <button className="account-action justify-self-start" type="button"
      onClick={() => setLimit(limit + 20)}>Show older runs ({rows.length - limit} left)</button>}
    <p className="text-sm">A dash means the count was not recorded. Use Sync History in Sheets for recovery notes.</p>
  </div>;
}
