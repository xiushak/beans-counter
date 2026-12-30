import { displayAmount } from "../format";
import { isSheetErrorText } from "../sheets/cells";
import type { CategorySelection } from "../transactions/category-overrides";
import { reimbursementSnapshot } from "../transactions/reimbursement-data";
import type { TransactionSummary, TransactionDetail } from "../transactions/types";
import type { WorkbookEdit } from "../workbook/schema";
import { categoryLabel, type CategoryRow } from "./category-preview";
import { reviewSnapshot, type ReviewItem, type DecisionKind } from "./queue";
import type { VenmoQueue } from "./venmo";

export const batchLimit = 12;
export type BulkSnapshot = TransactionSummary & Pick<TransactionDetail, "reimbursement"> & {
  editor?: Pick<NonNullable<TransactionDetail["editor"]>, "sheet" | "identity" | "recordId" | "memoKey"> & { fields: { tags: string } };
};

export type BulkChange = { summary: string; edit?: WorkbookEdit };
export type BulkLine = BulkChange & { label: string };
export type Treatment = Exclude<Extract<WorkbookEdit, { type: "venmo.resolve" }>["payload"]["treatment"], "Reimbursement">;

export function categoryChange(row: CategoryRow | undefined, choice: CategorySelection): BulkChange {
  if (!row?.identity) return { summary: "Missing or ambiguous transaction ID" };
  if (row.split) return { summary: "Edit the category split separately" };
  if (!choice.category) return { summary: "Choose a category" };
  const { transactionId, revision } = row.identity;
  if (row.category === choice.category && (row.subcategory ?? "") === choice.subcategory && row.protected)
    return { summary: "Already assigned" };
  return {
    summary: categoryLabel(row) + " → " + categoryLabel(choice) + " (one-off)",
    edit: { requestId: crypto.randomUUID(), type: "transaction.category.set",
      payload: { transactionId, expectedRevision: revision, ...choice } },
  };
}

export function detailChange(tx: BulkSnapshot, action: "tags" | "reimbursement", tags: string): BulkChange {
  if (action === "tags") {
    const e = tx.editor;
    if (!e || e.memoKey) return { summary: "Tags require a verified monthly record" };
    if (isSheetErrorText(tags) || !tags.trim()) return { summary: "Enter valid tags" };
    if (tags === e.fields.tags) return { summary: "Tags unchanged" };
    return { summary: (e.fields.tags || "No tags") + " → " + tags, edit: {
      type: "transaction.correct", requestId: crypto.randomUUID(),
      payload: { sheet: e.sheet, identity: e.identity, recordId: e.recordId, changes: { tags }, expected: { tags: e.fields.tags } },
    } };
  }
  const r = tx.reimbursement;
  if (!r?.canEdit || r.issue || r.revision || r.source !== "none" || r.allocations.length ||
      r.linkedBalance || r.originalMinor <= 0 || r.originalMinor !== tx.amountMinor || tx.type !== "Charge")
    return { summary: "Requires a charge without existing reimbursement history" };
  return { summary: "Expect back " + displayAmount(r.originalMinor), edit: {
    type: "transaction.reimbursement.set", requestId: crypto.randomUUID(),
    payload: { transactionId: r.transactionId, expectedRevision: r.revision,
      expectedBalance: reimbursementSnapshot(r, r.originalMinor), expectedLinkedBalance: null,
      expectedMinor: r.originalMinor, receivedMinor: 0, allocations: [], previous: [] },
  } };
}

export function proposalChange(item: ReviewItem, decision: DecisionKind, note: string): BulkChange {
  if (!item.canPropose || item.refundReview || item.conflictingEvidence || item.recordedDecision ||
      item.latestDecisionOperationId === undefined || (decision === "edit" && !note.trim()))
    return { summary: "Review individually" };
  return { summary: "Propose " + decision + (note ? " · " + note : ""), edit: {
    type: "review.decide", requestId: crypto.randomUUID(),
    payload: { transactionId: item.transactionId, expectedLatestOperationId: item.latestDecisionOperationId,
      expected: reviewSnapshot(item), decision, note },
  } };
}

export function venmoChange(item: VenmoQueue["items"][number], treatment: Treatment, choice: CategorySelection): BulkChange {
  const spending = treatment === "Spending";
  if (!item.id || item.remaining !== undefined || (spending && (item.direction !== "Paid" || !choice.category)) ||
    (treatment === "Other receipt" && item.direction !== "Received")) return { summary: "Review individually" };
  return { summary: spending ? "Spending · " + categoryLabel(choice) : treatment, edit: {
    type: "venmo.resolve", requestId: crypto.randomUUID(),
    payload: { id: item.id, revision: item.revision, treatment, charge: "",
      category: spending ? choice.category : "", subcategory: spending ? choice.subcategory : "" },
  } };
}

export function sameSelection(a: TransactionSummary, b: TransactionSummary) {
  return a.type === b.type && a.type !== "Manual" && a.key === b.key && a.amountMinor === b.amountMinor && a.date === b.date && a.merchant === b.merchant && a.card === b.card;
}

// One audited request per row. Stop on the first error and retain that exact intent for retry.
export async function saveBatch(edits: WorkbookEdit[], start: number, save: (edit: WorkbookEdit) => Promise<unknown>,
  confirmed: (count: number) => void) {
  for (let i = start; i < edits.length; i++) {
    await save(edits[i]);
    confirmed(i + 1);
  }
}
