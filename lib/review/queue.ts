import type { TransactionSummary } from "../transactions/types";
import type { RefundLink } from "../transactions/refund-links";
import { isCategoryTransactionId } from "../transactions/category-overrides";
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
export const reviewDecisionRange = "'Review Decisions'!A1:G5002";
export type DecisionKind = "approve" | "edit" | "dismiss" | "defer";
export type RecordedDecision = { decision: DecisionKind; note: string; decidedAt: string };
export type ReviewItem = ReviewSnapshot & {
  refundReview?: boolean;
  refundLinks?: RefundLink[];
  recordedDecision?: RecordedDecision;
  latestDecisionOperationId?: string;
  transactionId: string;
  transaction?: Pick<TransactionSummary, "key" | "category" | "subcategory" | "timeEt">;
  conflictingEvidence?: true;
  date: string;
  canPropose: boolean;
  sourceUrl?: string;
  emailUrl?: string;
};
export type QueueSource = "fixture" | "sheets";
export function reviewTransactionKey(item: ReviewItem): string | undefined {
  return item.transaction?.key ?? (isCategoryTransactionId(item.transactionId) ? `email-${item.transactionId}` : undefined);
}

export type ReviewQueue = { source: QueueSource; status: "ready" | "unavailable"; decisionHistory: "available" | "unavailable"; items: ReviewItem[]; canRecord?: boolean;
  venmo?: import("./venmo").VenmoQueue;
  categories?: RuleCategory[];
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

function sourceLinks(workbookId: string | undefined, id: string, source: unknown, email: unknown) {
  const links: Pick<ReviewItem, "sourceUrl" | "emailUrl"> = {};
  if (workbookId && typeof source === "string") {
    const prefix = `https://docs.google.com/spreadsheets/d/${encodeURIComponent(workbookId)}/edit#`;
    if (source.startsWith(prefix) && /^gid=\d{1,12}&range=B[1-9]\d{0,6}$/.test(source.slice(prefix.length))) {
      links.sourceUrl = source;
    }
  }
  if (stableId.test(id) && typeof email === "string") {
    const match = /^https:\/\/mail\.google\.com\/mail\/u\/(\d+)\/#(?:all|inbox|label\/[^/?#]+)\/([A-Za-z0-9_-]+)$/.exec(email);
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
    const evidenceRow = evidence[index];
    const sameEvidence = evidenceRow && row.slice(0, 6).every((value, column) =>
      (evidenceRow[column] ?? "") === (value ?? ""));
    const links = sameEvidence ? sourceLinks(workbookId, transactionId, evidenceRow[6], evidenceRow[7]) : {};
    const [sourceClaim, emailClaim] = row.slice(6, 8).map((value) =>
      typeof value === "string" && /^https?:\/\//i.test(value) ? value : undefined);
    const directLinks = sourceLinks(workbookId, transactionId, sourceClaim, emailClaim);
    const conflictingEvidence =
      (evidenceRow?.slice(6, 8).some((value) => value != null && value !== "") && !sameEvidence) ||
      (sameEvidence && ((evidenceRow[6] && !links.sourceUrl) || (evidenceRow[7] && !links.emailUrl))) ||
      (sourceClaim && (!directLinks.sourceUrl || (links.sourceUrl && directLinks.sourceUrl !== links.sourceUrl))) ||
      (emailClaim && (!directLinks.emailUrl || (links.emailUrl && directLinks.emailUrl !== links.emailUrl)));
    counts.set(transactionId, (counts.get(transactionId) ?? 0) + 1);
    items.push({
      dateSerial, date: new Date((dateSerial - 25569) * 86400000).toISOString().slice(0, 10),
      merchant, amountMinor, alertStatus, reason, transactionId,
      canPropose: Boolean(merchant.trim() && reason.trim() && stableId.test(transactionId)),
      ...(conflictingEvidence ? { conflictingEvidence: true as const } : { ...directLinks, ...links }),
    });
  });
  if (sawEmptyNotice && items.length) throw new Error("Inconsistent review queue");
  for (const item of items) item.canPropose &&= counts.get(item.transactionId) === 1;
  return { source, status: "ready", decisionHistory: "unavailable", items };
}

export function isDecision(value: unknown): value is DecisionKind {
  return value === "approve" || value === "edit" || value === "dismiss" || value === "defer";
}

export function reviewSnapshot({ dateSerial, merchant, amountMinor, alertStatus, reason }: ReviewSnapshot): ReviewSnapshot {
  return { dateSerial, merchant, amountMinor, alertStatus, reason };
}

export function matchesReviewSnapshot(value: unknown, expected: ReviewSnapshot): boolean {
  if (!value || typeof value !== "object") return false;
  const snapshot = value as Partial<ReviewSnapshot>;
  return snapshot.dateSerial === expected.dateSerial && snapshot.merchant === expected.merchant &&
    snapshot.amountMinor === expected.amountMinor && snapshot.alertStatus === expected.alertStatus && snapshot.reason === expected.reason;
}

/** Only the latest disposition for this owner and the exact visible snapshot may classify an item. */
export function attachReviewDecisions(queue: ReviewQueue, rows: Matrix, actor: string): ReviewQueue {
  if (!reviewDecisionHeader.every((name, column) => rows[0]?.[column] === name) || rows.length > 5001) return queue;
  const byId = new Map(queue.items.filter((item) => item.canPropose).map((item) => [item.transactionId, item]));
  const latest = new Map<string, { operationId: string; decidedAt: string; matched?: RecordedDecision }>();
  for (const [operationId, id, decision, noteCell, decidedAt, subject, rawSnapshot] of rows.slice(1)) {
    const item = typeof id === "string" ? byId.get(id) : undefined;
    if (subject !== actor || !item) continue;
    const note = noteCell ?? "";
    if (typeof operationId !== "string" || !operationId || !isDecision(decision) ||
      typeof note !== "string" || note.length > 500 || typeof decidedAt !== "string" ||
      !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(decidedAt) ||
      !Number.isFinite(Date.parse(decidedAt)) || typeof rawSnapshot !== "string" || rawSnapshot.length > 4000) return queue;
    if ((latest.get(item.transactionId)?.decidedAt ?? "") > decidedAt) continue;
    let snapshot: unknown;
    try { snapshot = JSON.parse(rawSnapshot); } catch { return queue; }
    if (!snapshot || typeof snapshot !== "object") return queue;
    const matches = matchesReviewSnapshot(snapshot, item);
    latest.set(item.transactionId, { operationId, decidedAt, matched: matches ? { decision, decidedAt, note } : undefined });
  }
  return { ...queue, decisionHistory: "available", items: queue.items.map((item) => {
    if (!item.canPropose) return item;
    const decision = latest.get(item.transactionId);
    return { ...item, latestDecisionOperationId: decision?.operationId ?? "", recordedDecision: decision?.matched };
  }) };
}
