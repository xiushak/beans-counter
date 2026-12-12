import type { CommandSummary } from "../commands/schema";

const completedCheckpoints = {
  "sync.script": "script.completed",
  "sync.ai": "ai.completed",
  "sync.both": "both.completed",
  "review.run": "review.completed",
} as const;

function isCount(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0 && value <= 1_000_000;
}

export function completedRunSummary(command: Pick<CommandSummary, "type" | "status" | "result">) {
  if (command.status !== "completed" || !Object.hasOwn(completedCheckpoints, command.type)) return null;
  const checkpoint = completedCheckpoints[command.type as keyof typeof completedCheckpoints];
  const result = command.result;
  if (!result || typeof result !== "object" || !("checkpoint" in result) || result.checkpoint !== checkpoint ||
    !("added" in result) || !isCount(result.added) || !("skipped" in result) || !isCount(result.skipped) ||
    !("reviewCount" in result) || !isCount(result.reviewCount)) return null;
  return { added: result.added, skipped: result.skipped, reviewCount: result.reviewCount, checkpoint };
}
