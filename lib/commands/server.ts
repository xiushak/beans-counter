import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { getOwnerSheetsAccessToken } from "@/lib/auth/session";
import { COMMAND_INBOX_HEADER, configuredCommandInboxId } from "./inbox";
import {
  commandTypes,
  isCommandStatus,
  isUuid,
  parseCommand,
  type CommandEnvelope,
  type CommandRequest,
  type CommandSummary,
} from "./schema";

const MAX_ROWS = 5000;
const READ_ROWS = 5100;
const HISTORY_LIMIT = 50;
const EXPIRES_IN_MS = 15 * 60 * 1000;

function inboxSettings() {
  if (process.env.BUDGET_DATA_SOURCE !== "sheets" || process.env.VERCEL_ENV === "preview") return null;
  const id = configuredCommandInboxId();
  const secret = process.env.BUDGET_COMMAND_SECRET;
  if (!id || !secret || Buffer.byteLength(secret, "utf8") < 32) return null;
  return { id, secret };
}

export function commandCapabilities() {
  if (!inboxSettings()) return [];
  const enabled = new Set(process.env.BUDGET_COMMAND_ENABLED_TYPES?.split(",").map(type => type.trim()));
  return commandTypes.filter(type => enabled.has(type));
}

export async function ownerCommandCapabilities(owner: { subject: string }) {
  const capabilities = commandCapabilities();
  if (!capabilities.length) return capabilities;
  return await getOwnerSheetsAccessToken(owner, "inbox") ? capabilities : [];
}

function signature(text: string, secret: string) {
  return createHmac("sha256", secret).update(text, "utf8").digest("hex");
}

function verified(raw: string, signed: string, secret: string) {
  return /^[a-f0-9]{64}$/.test(signed) &&
    timingSafeEqual(Buffer.from(signed, "hex"), Buffer.from(signature(raw, secret), "hex"));
}

function isIsoInstant(value: unknown): value is string {
  if (typeof value !== "string") return false;
  const date = new Date(value);
  return Number.isFinite(date.getTime()) && date.toISOString() === value;
}

function commandResult(action: CommandRequest, value: unknown): unknown {
  if (typeof value !== "string" || value.length > 2000) return;
  try {
    const result = JSON.parse(value);
    if (!result || typeof result !== "object") return;
    if (action.type === "transaction.correct") return result.corrected === true ? { corrected: true } : undefined;
    if (action.type === "dashboard.save") {
      return isUuid(result.revision) && result.revision === action.requestId
        ? { revision: result.revision } : undefined;
    }
    if (action.type === "review.decide") {
      return result.decision === action.payload.decision ? { decision: result.decision } : undefined;
    }
    const counts = [result.added, result.skipped, result.reviewCount];
    if (!counts.every(value => Number.isSafeInteger(value) && value >= 0 && value <= 1000000)) return;
    const checkpoint = typeof result.checkpoint === "string" && /^(script|ai|both|review)\.completed$/.test(result.checkpoint)
      ? result.checkpoint : undefined;
    return { added: counts[0], skipped: counts[1], reviewCount: counts[2], checkpoint };
  } catch {
    return;
  }
}

function rowCommand(row: unknown[], actor: string, secret: string) {
  const [id, raw, signed, status, updatedAt, message, result] = row;
  if (typeof raw !== "string" || typeof signed !== "string" || !isCommandStatus(status) ||
      !verified(raw, signed, secret)) return null;
  try {
    const envelope = JSON.parse(raw);
    if (envelope?.version !== 1 || envelope.actor !== actor || envelope.id !== id ||
        !isIsoInstant(envelope.issuedAt) || !isIsoInstant(envelope.expiresAt)) return null;
    const action = parseCommand({ requestId: id, type: envelope.type, payload: envelope.payload });
    if (!action) return null;

    const summary: CommandSummary = {
      id: action.requestId, type: action.type, status, createdAt: envelope.issuedAt,
      updatedAt: isIsoInstant(updatedAt) ? updatedAt : envelope.issuedAt,
    };
    if (typeof message === "string" && message) summary.message = message.slice(0, 200);
    if (status === "completed") {
      const parsedResult = commandResult(action, result);
      if (parsedResult !== undefined) summary.result = parsedResult;
    }
    return { action, summary };
  } catch {
    return null;
  }
}

const STATUS_PRIORITY = { queued: 0, running: 1, failed: 2, conflict: 3, completed: 4 };

type InboxSettings = NonNullable<ReturnType<typeof inboxSettings>>;

async function request(settings: InboxSettings, accessToken: string, range: string, append?: unknown[]) {
  const url = new URL(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(settings.id)}/values/${encodeURIComponent(range)}${append ? ":append" : ""}`,
  );
  let body: string | undefined;
  if (append) {
    url.searchParams.set("valueInputOption", "RAW");
    url.searchParams.set("insertDataOption", "INSERT_ROWS");
    body = JSON.stringify({ values: [append] });
  } else {
    url.searchParams.set("valueRenderOption", "UNFORMATTED_VALUE");
  }
  const response = await fetch(url, {
    method: append ? "POST" : "GET",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      ...(append ? { "Content-Type": "application/json" } : {}),
    },
    body,
    cache: "no-store",
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) throw new Error("Command inbox unavailable.");
  return response.json();
}

async function readInbox(settings: InboxSettings, actor: string, accessToken: string) {
  const { values } = await request(settings, accessToken, `Commands!A1:H${READ_ROWS + 1}`);
  if (!Array.isArray(values) || !Array.isArray(values[0]) ||
      !COMMAND_INBOX_HEADER.every((name, index) => values[0][index] === name)) {
    throw new Error("Command inbox header mismatch.");
  }
  const commands = new Map<string, NonNullable<ReturnType<typeof rowCommand>>>();
  for (const row of values.slice(1)) {
    if (!Array.isArray(row)) continue;
    const command = rowCommand(row, actor, settings.secret);
    if (!command) continue;
    const { id, status } = command.summary;
    const prior = commands.get(id);
    if (!prior || STATUS_PRIORITY[status] > STATUS_PRIORITY[prior.summary.status]) {
      commands.set(id, command);
    }
  }
  return { commands, full: values.length > MAX_ROWS };
}

export async function listCommands(actor: string, accessToken: string, id?: string) {
  const settings = inboxSettings();
  if (!settings) return [];
  const { commands } = await readInbox(settings, actor, accessToken);
  if (id) {
    const command = commands.get(id);
    return command ? [command.summary] : [];
  }
  return [...commands.values()]
    .map(entry => entry.summary)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, HISTORY_LIMIT);
}

export async function queueCommand(actor: string, accessToken: string, command: CommandRequest) {
  const settings = inboxSettings();
  if (!settings || !commandCapabilities().includes(command.type)) return { state: "disabled" } as const;
  const { commands, full } = await readInbox(settings, actor, accessToken);
  const previous = commands.get(command.requestId);
  if (previous) {
    if (JSON.stringify(previous.action) !== JSON.stringify(command)) return { state: "collision" } as const;
    return { state: "accepted", id: previous.summary.id, status: previous.summary.status } as const;
  }
  if (full) return { state: "full" } as const;

  const now = Date.now();
  const { requestId, ...action } = command;
  const envelope: CommandEnvelope = {
    ...action, version: 1, id: requestId, actor, issuedAt: new Date(now).toISOString(),
    expiresAt: new Date(now + EXPIRES_IN_MS).toISOString(),
  };
  const raw = JSON.stringify(envelope);
  await request(settings, accessToken, "Commands!A:H", [
    requestId, raw, signature(raw, settings.secret), "queued", envelope.issuedAt, "", "", 0,
  ]);
  return { state: "accepted", id: requestId, status: "queued" } as const;
}
