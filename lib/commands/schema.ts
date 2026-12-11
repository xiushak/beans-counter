export const commandTypes = [
  "transaction.correct", "sync.script", "sync.ai", "sync.both", "review.run", "review.decide", "dashboard.save",
] as const;
export type CommandType = typeof commandTypes[number];
export const commandStatuses = ["queued", "running", "completed", "conflict", "failed"] as const;
export type CommandStatus = typeof commandStatuses[number];

export type ChartConfig = {
  id: string;
  title: string;
  metric: "gross" | "net";
  period: "day" | "week" | "month" | "year";
  start: string;
  end: string;
  kind?: "bar" | "line";
  category?: string;
};

export type CommandSummary = {
  id: string;
  type: CommandType;
  status: CommandStatus;
  createdAt: string;
  updatedAt: string;
  message?: string;
  result?: unknown;
};

type CorrectionField = "memo" | "category" | "subcategory" | "tags";
type CorrectionValues = Partial<Record<CorrectionField, string>>;
type CommandAction =
  | { type: "transaction.correct"; payload: {
      sheet: string; recordId: string; changes: CorrectionValues; expected: CorrectionValues;
    } }
  | { type: "sync.script" | "sync.ai" | "sync.both" | "review.run"; payload: Record<string, never> }
  | { type: "review.decide"; payload: {
      transactionId: string;
      expected: { dateSerial: number; merchant: string; amountMinor: number; alertStatus: string; reason: string };
      decision: "approve" | "edit" | "dismiss" | "defer";
      note: string;
    } }
  | { type: "dashboard.save"; payload: { expectedRevision: string; charts: ChartConfig[] } };

export type CommandRequest = CommandAction & { requestId: string };
export type CommandEnvelope = CommandAction & {
  version: 1;
  id: string;
  actor: string;
  issuedAt: string;
  expiresAt: string;
};

export function isUuid(value: unknown): value is string {
  return typeof value === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(value);
}

export function isMonth(value: unknown): value is string {
  return typeof value === "string" && /^(19|20|21)\d{2}-(0[1-9]|1[0-2])$/.test(value);
}

export function isIsoDay(value: unknown): value is string {
  if (typeof value !== "string" || !/^(19|20|21)\d{2}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export function isCommandType(value: unknown): value is CommandType {
  return commandTypes.some(type => type === value);
}

export function isCommandStatus(value: unknown): value is CommandStatus {
  return commandStatuses.some(status => status === value);
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function permittedKeys(value: Record<string, unknown>, keys: readonly string[]) {
  return Object.keys(value).every(key => keys.includes(key));
}

function limitedText(value: unknown, max: number): value is string {
  return typeof value === "string" && value.length <= max && !value.includes("\u0000");
}

export function parseChartConfigs(value: unknown): ChartConfig[] | null {
  if (!Array.isArray(value) || value.length > 8) return null;
  const charts: ChartConfig[] = [];
  const ids = new Set<string>();

  for (const chart of value) {
    if (!isObject(chart) || !permittedKeys(chart, ["id", "title", "metric", "period", "start", "end", "kind", "category"])) return null;
    const { id, title, metric, period, start, end, kind, category } = chart;
    if (!isUuid(id) || ids.has(id) || !limitedText(title, 80) || !title.trim() ||
        (metric !== "gross" && metric !== "net") ||
        (period !== "day" && period !== "week" && period !== "month" && period !== "year") ||
        !isIsoDay(start) || !isIsoDay(end) || start > end ||
        (kind !== undefined && kind !== "bar" && kind !== "line") ||
        (category !== undefined && (metric !== "net" || !limitedText(category, 80)))) return null;

    ids.add(id);
    charts.push({
      id, title: title.trim(), metric, period, start, end,
      ...(kind === undefined ? {} : { kind }),
      ...(typeof category === "string" && category.trim() ? { category: category.trim() } : {}),
    });
  }

  return charts;
}

const correctionFields = ["memo", "category", "subcategory", "tags"] as const;

function parseCorrectionValues(value: unknown): CorrectionValues | null {
  if (!isObject(value) || !permittedKeys(value, correctionFields)) return null;
  const parsed: CorrectionValues = {};
  for (const field of correctionFields) {
    if (!Object.hasOwn(value, field)) continue;
    const fieldValue = value[field];
    if (!limitedText(fieldValue, field === "memo" ? 1000 : 250)) return null;
    parsed[field] = fieldValue;
  }
  return Object.keys(parsed).length ? parsed : null;
}

export function parseCommand(value: unknown): CommandRequest | null {
  if (!isObject(value) || !permittedKeys(value, ["requestId", "type", "payload"])) return null;
  const { requestId, type, payload } = value;
  if (!isUuid(requestId) || !isCommandType(type) || !isObject(payload)) return null;
  switch (type) {
    case "transaction.correct": {
      if (!permittedKeys(payload, ["sheet", "recordId", "changes", "expected"])) return null;
      const { sheet, recordId } = payload;
      const changes = parseCorrectionValues(payload.changes);
      const expected = parseCorrectionValues(payload.expected);
      if (!isMonth(sheet) || !isUuid(recordId) || !changes || !expected ||
          Object.keys(changes).join() !== Object.keys(expected).join()) return null;
      return { requestId, type, payload: { sheet, recordId, changes, expected } };
    }
    case "dashboard.save": {
      if (!permittedKeys(payload, ["expectedRevision", "charts"])) return null;
      const { expectedRevision } = payload;
      const charts = parseChartConfigs(payload.charts);
      if (!(expectedRevision === "" || isUuid(expectedRevision)) || !charts) return null;
      return { requestId, type, payload: { expectedRevision, charts } };
    }
    case "review.decide": {
      if (!permittedKeys(payload, ["transactionId", "expected", "decision", "note"])) return null;
      const { transactionId, expected, decision, note } = payload;
      if (typeof transactionId !== "string" || !/^[A-Za-z0-9_-]{8,128}$/.test(transactionId) ||
          !limitedText(note, 500) || (decision === "edit" && !note.trim()) ||
          (decision !== "approve" && decision !== "edit" && decision !== "dismiss" && decision !== "defer") ||
          !isObject(expected) || !permittedKeys(expected, ["dateSerial", "merchant", "amountMinor", "alertStatus", "reason"])) return null;
      const { dateSerial, merchant, amountMinor, alertStatus, reason } = expected;
      if (typeof dateSerial !== "number" || !Number.isInteger(dateSerial) || dateSerial < 1 || dateSerial > 2958465 ||
          typeof amountMinor !== "number" || !Number.isSafeInteger(amountMinor) ||
          !limitedText(merchant, 300) || !merchant.trim() ||
          !limitedText(alertStatus, 160) || !limitedText(reason, 160) || !reason.trim()) return null;
      return { requestId, type, payload: {
        transactionId, expected: { dateSerial, merchant, amountMinor, alertStatus, reason }, decision, note,
      } };
    }
    default:
      return Object.keys(payload).length ? null : { requestId, type, payload: {} };
  }
}
