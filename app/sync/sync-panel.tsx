"use client";

import Link from "next/link";
import type { CommandSummary, CommandType } from "@/lib/commands/schema";
import { completedRunSummary } from "@/lib/review/run-summary";
import { useCommandInbox } from "./use-command-inbox";

const actions: ReadonlyArray<{ type: CommandType; label: string; detail: string }> = [
  { type: "sync.script", label: "Script Sync", detail: "Run the deterministic import." },
  { type: "sync.ai", label: "AI Sync", detail: "Send unresolved items to the configured AI reviewer." },
  { type: "sync.both", label: "Run Both", detail: "Run the script first, then review unresolved items with AI." },
  { type: "review.run", label: "Run Review", detail: "Start the configured review job." },
];

function decisionResult(command: CommandSummary): string | undefined {
  const result = command.result;
  if (command.type !== "review.decide" || !result || typeof result !== "object" || !("decision" in result)) return;
  switch (result.decision) {
    case "approve": return "Approve";
    case "edit": return "Suggested edit";
    case "dismiss": return "Dismiss";
    case "defer": return "Defer";
  }
}

export function SyncPanel() {
  const { inbox, unavailable, submitting, message, refresh, submit } = useCommandInbox();
  const history = inbox?.commands.filter((command) => actions.some((action) => action.type === command.type) || command.type === "review.decide");
  const activeJobs = new Set(history?.filter((run) => run.status === "queued" || run.status === "running").map((run) => run.type));
  const hasEnabledJobs = inbox?.capabilities.some((type) => actions.some((action) => action.type === type));
  return (
    <div className="grid gap-4">
      <section className="report-panel">
        <h2>Run a job</h2>
        <p className="report-panel__description">
          {unavailable ? "The command inbox is unavailable. " : !inbox ? "Checking connected jobs…" :
            hasEnabledJobs ? "Available jobs run through the connected worker." : "Connect the worker to run jobs here."}
          {(unavailable || (inbox && !hasEnabledJobs)) &&
            <> <Link className="underline" href="/settings" prefetch={false}>Open setup</Link></>}
        </p>
        <div className="grid gap-3 sm:grid-cols-2">
          {actions.map((action) => {
            const enabled = inbox?.capabilities.includes(action.type);
            const inProgress = [...activeJobs].some((type) => type === action.type ||
              (action.type.startsWith("sync.") && type.startsWith("sync.") && (action.type === "sync.both" || type === "sync.both")));
            return (
              <div key={action.type} className="rounded-lg border border-[var(--border)] p-4">
                <button type="button" className="account-action disabled:cursor-default disabled:opacity-50"
                  disabled={!enabled || submitting || inProgress} onClick={() => void submit(action.type, {})}>{action.label}</button>
                <p className="panel-empty mt-2">{action.detail}</p>
                {inProgress && <p className="text-xs mt-1">Already queued or running</p>}
                {inbox && !enabled && <p className="text-xs mt-1">Job disabled</p>}
              </div>
            );
          })}
        </div>
        <p className="mt-2" role="status">{submitting ? "Submitting…" : message}</p>
      </section>
      <section className="report-panel">
        <div className="flex flex-wrap justify-between items-center gap-2">
          <h2>Recent runs and review decisions</h2>
          <button type="button" className="account-action" onClick={() => void refresh()}>Refresh history</button>
        </div>
        {unavailable ? <p className="panel-empty">History is unavailable.</p> :
          !history ? <p className="panel-empty">Loading history…</p> :
          !history.length ? <p className="panel-empty mt-3">No sync or review commands in recent history.</p> :
          <ol className="mt-3 divide-y divide-[var(--border)]">
            {history.map((command) => {
              const run = completedRunSummary(command);
              const decision = command.status === "completed" ? decisionResult(command) : undefined;
              return (
              <li key={command.id} className="py-3">
                <div className="flex flex-wrap items-baseline justify-between gap-x-4">
                  <strong>{actions.find((action) => action.type === command.type)?.label ?? "Review decision"}</strong>
                  <span className="capitalize">{command.status}</span>
                </div>
                <time className="text-sm" dateTime={command.createdAt}>{new Date(command.createdAt).toLocaleString()}</time>
                {decision && <p className="text-sm">Recorded proposal · {decision}</p>}
                {run && <div className="text-sm">
                  <p>{run.added} added · {run.skipped} skipped · {run.reviewCount} for review</p>
                  <p className="panel-empty">Checkpoint · {run.checkpoint}</p>
                </div>}
                {command.message && <p className="panel-empty">{command.message}</p>}
              </li>
              );
            })}
          </ol>}
        <Link className="mt-3 inline-block underline" href="/review" prefetch={false}>Open transaction review</Link>
      </section>
    </div>
  );
}
