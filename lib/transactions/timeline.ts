import { displayAmount } from "../format";
import type { TransactionDetail } from "./types";

type Rows = readonly (readonly unknown[])[];
export type TimelineEvent = { day: string; title: string; at?: string; amount?: number; key?: string };

function parsed(value: unknown): unknown {
  try { return typeof value === "string" ? JSON.parse(value) : null; }
  catch { return null; }
}

function auditLabel(type: unknown, value: unknown, previous: unknown): string | undefined {
  const after = parsed(value);
  switch (type) {
    case "transaction.correct": return "Transaction corrected";
    case "transaction.memo.set": return value ? "Memo updated" : "Memo cleared";
    case "transaction.manual.set": {
      const before = parsed(previous);
      if (after && typeof after === "object" && "deleted" in after && after.deleted === true) return "Manual expense deleted";
      if (before && typeof before === "object" && "deleted" in before && before.deleted === true) return "Manual expense restored";
      return previous ? "Manual expense edited" : "Manual expense added";
    }
    case "transaction.category.set": {
      if (after && typeof after === "object" && "category" in after && typeof after.category === "string") {
        return "Category changed to " + after.category;
      }
      return after === null && value === "null" ? "Category override removed" : "Category updated";
    }
    case "transaction.payment.set":
      if (Array.isArray(after) && after[1] === "Automatic") return "Automatic payment amount restored";
      return Array.isArray(after) && Number.isSafeInteger(after[0])
        ? "Payment updated to " + displayAmount(after[0]) : "Payment updated";
    case "transaction.settle": return "Payment marked settled";
    case "transaction.refund.set": return Array.isArray(after) && after[1] === "" ? "Refund unlinked" : "Refund match updated";
    case "transaction.reimbursement.set":
      return after && typeof after === "object" && "deleted" in after && after.deleted === true
        ? "Reimbursement tracking removed" : "Reimbursement updated";
    case "transaction.split.set": return Array.isArray(after) && !after.length ? "Split removed" : "Category split updated";
    case "transaction.deletion.set": return after === true ? "Deleted" : after === false ? "Restored" : undefined;
    case "review.decide": return "Review proposal recorded";
  }
}

// The journal also contains unrelated merchants, owner identifiers and free text.
// Return only display events for a verified target, never raw audit rows.
export function auditEvents(rows: Rows, id?: string, record?: string): TimelineEvent[] | undefined {
  if ((!id && !record) || !["Type", "Applied At", "Actor", "State", "Result", "Target", "Before", "After"]
    .every((label, i) => rows[0]?.[i] === label)) return;
  return rows.slice(1).flatMap(([type, at, , state, , target, before, after]) => {
    if (state !== "completed" || typeof at !== "string" || !/^\d{4}-\d\d-\d\dT[\d:.]+Z$/.test(at)
      || !Number.isFinite(Date.parse(at))) return [];
    if (type === "transaction.correct") {
      if (!record || target !== record) return [];
    } else if (type === "transaction.settle") {
      const ids = parsed(target);
      if (!id || !Array.isArray(ids) || !ids.includes(id)) return [];
    } else if (!id || id !== target) return [];
    const title = auditLabel(type, after, before);
    if (!title) return [];
    const day = new Intl.DateTimeFormat("sv-SE", { timeZone: "America/New_York" }).format(new Date(at));
    return [{ day, at, title }];
  });
}

export function transactionEvents(tx: TransactionDetail) {
  const events: TimelineEvent[] = [{
    day: tx.date, title: tx.payment ? "Original card alert" : tx.manual ? "Manual expense" : tx.type, amount: tx.payment?.original ?? tx.amountMinor,
  }, ...tx.auditEvents ?? []];
  for (const link of tx.refundLinks ?? []) {
    if (link.confidence === "Unmatched") continue;
    const { date, amountMinor, key } = link.transaction;
    events.push({ day: date, title: link.relation + (link.confidence === "Likely" ? " (likely match)" : ""), amount: amountMinor, key });
  }
  for (const related of tx.reimbursementRelated ?? []) {
    events.push({ day: related.date, title: tx.type === "Credit" ? "Reimbursed purchase" : "Repayment applied",
      amount: related.amountMinor, key: related.key });
  }
  for (const allocation of tx.reimbursement?.allocations ?? []) {
    const item = tx.reimbursement?.credits?.find(c => c.id === allocation.creditId);
    if (item && !tx.reimbursementRelated?.some(r => r.key === item.key)) {
      events.push({ day: item.date, title: "Repayment from " + item.card, amount: allocation.cents });
    }
  }
  return events.sort((a, b) => a.day.localeCompare(b.day) || (a.at ?? "").localeCompare(b.at ?? ""));
}
