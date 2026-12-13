import type { MerchantRule, RuleCategory } from "./merchant-rules";

export const reviewHeader = ["Date", "Merchant", "Amount (USD)", "Alert status", "Review reason", "Transaction ID", "Monthly tab", "Email"];
const emptyQueue = "No transactions need review";
const stableId = /^[A-Za-z0-9_-]{8,128}$/;

export type ReviewSnapshot = {
  dateSerial: number;
  merchant: string;
  amountMinor: number;
  alertStatus: string;
  reason: string;
};
export const reviewDecisionHeader = ["Operation ID", "Transaction ID", "Decision", "Note", "Decided At", "Actor", "Reviewed Snapshot"];
type DecisionKind = "approve" | "edit" | "dismiss" | "defer";
export type RecordedDecision = { decision: DecisionKind; note: string; decidedAt: string };
export type ReviewItem = ReviewSnapshot & {
  recordedDecision?: RecordedDecision;
  transactionId: string;
  date: string;
  canPropose: boolean;
  sourceUrl?: string;
  emailUrl?: string;
};
export type QueueSource = "fixture" | "sheets";
export type ReviewQueue = { source: QueueSource; status: "ready" | "unavailable"; decisionHistory: "available" | "unavailable"; items: ReviewItem[]; canRecord?: boolean;
  ruleEditor?: { categories: RuleCategory[]; rules: MerchantRule[]; canAdd: boolean };
};

type Matrix = readonly (readonly unknown[])[];
function textCell(value: unknown, max: number): string {
  if (value == null) return "";
  if (typeof value !== "string" || value.length > max || /^#(REF!|N\/A|DIV\/0!|VALUE!|NAME\?|NUM!|NULL!|ERROR!)$/.test(value)) {
    throw new Error("Invalid review field");
  }
  return value;
}

function sourceLinks(workbookId: string | undefined, evidence: readonly unknown[], id: string) {
  const links: Pick<ReviewItem, "sourceUrl" | "emailUrl"> = {};
  if (workbookId && typeof evidence[6] === "string") {
    const prefix = `https://docs.google.com/spreadsheets/d/${encodeURIComponent(workbookId)}/edit#`;
    if (evidence[6].startsWith(prefix) && /^gid=\d{1,12}&range=B[1-9]\d{0,6}$/.test(evidence[6].slice(prefix.length))) {
      links.sourceUrl = evidence[6];
    }
  }
  if (stableId.test(id) && typeof evidence[7] === "string") {
    const match = /^https:\/\/mail\.google\.com\/mail\/u\/(\d+)\/#(?:all|inbox|label\/[^/?#]+)\/([A-Za-z0-9_-]+)$/.exec(evidence[7]);
    if (match?.[2] === id) links.emailUrl = `https://mail.google.com/mail/u/${match[1]}/#all/${id}`;
  }
  return links;
}

export function buildReviewQueue(rows: Matrix, evidence: Matrix, source: QueueSource, workbookId?: string): ReviewQueue {
  if (!reviewHeader.every((name, column) => rows[0]?.[column] === name)) throw new Error("Invalid review headers");
  const items: ReviewItem[] = [];
  const counts = new Map<string, number>();
  let sawEmptyNotice = false;
  rows.slice(1).forEach((row, index) => {
    if (row.slice(0, 6).every((value) => value == null || value === "")) return;
    if (row[0] === emptyQueue && row.slice(1, 6).every((value) => value == null || value === "")) {
      sawEmptyNotice = true;
      return;
    }
    const [dateSerial, merchantValue, amount, status, reasonValue, idValue] = row;
    if (typeof dateSerial !== "number" || !Number.isInteger(dateSerial) || dateSerial < 1 || dateSerial > 2958465) {
      throw new Error("Invalid review date");
    }
    if (typeof amount !== "number") throw new Error("Invalid review amount");
    const scaled = amount * 100;
    const amountMinor = Math.round(scaled);
    if (!Number.isSafeInteger(amountMinor) || Math.abs(scaled - amountMinor) > Math.max(1e-8, Math.abs(scaled) * Number.EPSILON)) {
      throw new Error("Invalid review precision");
    }
    const merchant = textCell(merchantValue, 300);
    const alertStatus = textCell(status, 160);
    const reason = textCell(reasonValue, 160);
    const transactionId = textCell(idValue, 500);
    const sameEvidence = evidence[index] && Array.from({ length: 6 }, (_, i) => i).every(
      (i) => (evidence[index][i] ?? "") === (row[i] ?? ""),
    );
    const links = sameEvidence ? sourceLinks(workbookId, evidence[index], transactionId) : {};
    counts.set(transactionId, (counts.get(transactionId) ?? 0) + 1);
    items.push({
      dateSerial, date: new Date((dateSerial - 25569) * 86400000).toISOString().slice(0, 10),
      merchant, amountMinor, alertStatus, reason, transactionId,
      canPropose: Boolean(merchant.trim() && reason.trim() && stableId.test(transactionId)), ...links,
    });
  });
  if (sawEmptyNotice && items.length) throw new Error("Inconsistent review queue");
  for (const item of items) item.canPropose &&= counts.get(item.transactionId) === 1;
  return { source, status: "ready", decisionHistory: "unavailable", items };
}

function isDecision(value: unknown): value is DecisionKind {
  return value === "approve" || value === "edit" || value === "dismiss" || value === "defer";
}

/** Only the latest disposition for this owner and the exact visible snapshot may classify an item. */
export function attachReviewDecisions(queue: ReviewQueue, rows: Matrix, actor: string): ReviewQueue {
  if (!reviewDecisionHeader.every((name, column) => rows[0]?.[column] === name) || rows.length > 5001) return queue;
  const byId = new Map(queue.items.filter((item) => item.canPropose).map((item) => [item.transactionId, item]));
  const latest = new Map<string, { decidedAt: string; matched?: RecordedDecision }>();
  for (const [operationId, id, decision, note, decidedAt, subject, rawSnapshot] of rows.slice(1)) {
    const item = typeof id === "string" ? byId.get(id) : undefined;
    if (subject !== actor || !item) continue;
    if (typeof operationId !== "string" || !operationId || !isDecision(decision) ||
      typeof note !== "string" || note.length > 500 || typeof decidedAt !== "string" ||
      !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(decidedAt) ||
      !Number.isFinite(Date.parse(decidedAt)) || typeof rawSnapshot !== "string" || rawSnapshot.length > 4000) return queue;
    if ((latest.get(item.transactionId)?.decidedAt ?? "") > decidedAt) continue;
    let snapshot;
    try { snapshot = JSON.parse(rawSnapshot); } catch { return queue; }
    if (!snapshot || typeof snapshot !== "object") return queue;
    const matches = snapshot.dateSerial === item.dateSerial && snapshot.merchant === item.merchant &&
      snapshot.amountMinor === item.amountMinor && snapshot.alertStatus === item.alertStatus && snapshot.reason === item.reason;
    latest.set(item.transactionId, { decidedAt, matched: matches ? { decision, decidedAt, note } : undefined });
  }
  return { ...queue, decisionHistory: "available", items: queue.items.map((item) => {
    const recordedDecision = latest.get(item.transactionId)?.matched;
    return recordedDecision ? { ...item, recordedDecision } : item;
  }) };
}
