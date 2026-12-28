import { createHash } from "node:crypto";
import {
  readSheetValues,
  updateRow,
  WorkbookWriteError,
  type WorkbookTab,
  type WorkbookWriteAccess,
} from "../workbook/sheets";
import { isCategoryTransactionId } from "./category-overrides";
import { indexTransactionsById, parseTransactions, TRANSACTION_RANGE, type ParsedTransaction } from "./data";
import { isTransactionDeleted, type TransactionDeletions } from "./deletion";
import { readTransactionDeletions } from "./deletion-workbook";
import { readReimbursementTracker } from "./reimbursements";
import { indexRefundLinks, refundHeaders } from "./refund-links";

type Rows = readonly (readonly unknown[])[];
type Index = ReturnType<typeof indexTransactionsById>;
export type RefundEdit = { id: string; refund: string; purchase: string; revision: string };
const headers = [...refundHeaders, "Evidence / notes", "Refund source", "Purchase source"];
export const refundRange = "'Refund Links'!A1:K1001";

function choice(id: string, { summary: s }: ParsedTransaction) {
  return { id, date: s.date, merchant: s.merchant, cents: s.amountMinor, category: s.category, status: s.status };
}

// Includes legacy single links and partial claims from the allocation table.
export function claimedCredits(entries: Iterable<{ creditId?: string; allocations?: { creditId: string }[] }>) {
  const claimed = new Set<string>();
  for (const entry of entries) {
    if (entry.creditId) claimed.add(entry.creditId);
    for (const share of entry.allocations ?? []) claimed.add(share.creditId);
  }
  return claimed;
}

export function refundEditor(id: string, rows: Rows, index: Index, deleted: TransactionDeletions) {
  const focus = index.get(id)?.summary;
  if (!focus?.cardEnding || !headers.every((h, i) => rows[0]?.[i] === h) || rows.length > 1000) return;
  const links = indexRefundLinks(rows, index, deleted);
  const purchases = [],
    refunds = [];
  for (const [key, tx] of index) {
    if (!tx || !isCategoryTransactionId(key) || isTransactionDeleted(deleted, key)) continue;
    const s = tx.summary;
    if (s.card !== focus.card || s.cardEnding !== focus.cardEnding) continue;
    if (s.type === "Charge" && s.amountMinor > 0) purchases.push(choice(key, tx));
    if (s.type === "Credit" && s.amountMinor < 0) {
      const existing = rows.find((row) => row[0] === key);
      if (existing && (!links.has(key) || existing.slice(0, 9).some((v) => String(v).startsWith("=")))) continue;
      refunds.push({ ...choice(key, tx), original: String(existing?.[1] ?? "") });
    }
  }
  if (![...refunds, ...purchases].some((c) => c.id === id)) return;
  const revision = createHash("sha256")
    .update(JSON.stringify([rows, refunds, purchases]))
    .digest("hex");
  return { id, revision, refunds, purchases };
}
export type RefundEditor = NonNullable<ReturnType<typeof refundEditor>>;

export function refundMutation(
  sheetId: number,
  rows: Rows,
  index: Index,
  deleted: TransactionDeletions,
  edit: RefundEdit,
) {
  const editor = refundEditor(edit.id, rows, index, deleted);
  const refund = editor?.refunds.find((r) => r.id === edit.refund);
  const purchase = editor?.purchases.find((p) => p.id === edit.purchase);
  if (
    !editor ||
    editor.revision !== edit.revision ||
    !refund ||
    ![refund.id, refund.original, edit.purchase].includes(edit.id) ||
    (!edit.purchase && !refund.original) ||
    (edit.purchase && !purchase)
  ) {
    throw new WorkbookWriteError("Refund evidence changed. Reload the transaction.", 409);
  }
  if (purchase) {
    const others = rows.slice(1).filter((row) => row[1] === purchase.id && row[0] !== refund.id);
    const allocated = others.reduce((sum, row) => {
      const other = editor.refunds.find((r) => r.id === row[0]);
      return other ? sum - other.cents : Infinity;
    }, 0);
    if (
      purchase.date > refund.date ||
      allocated - refund.cents > purchase.cents ||
      [purchase, refund].some(item => /failed|cancel+ed|reversed|declined/i.test(item.status ?? ""))
    ) {
      throw new WorkbookWriteError("Check purchase date, refund status and remaining charge amount.", 422);
    }
  }
  const found = rows.findIndex((r) => r[0] === refund.id);
  const vacant = rows.findIndex((row, i) => i > 0 && row.every(v => v == null || v === ""));
  const line = found >= 0 ? found + 1 : vacant > 0 ? vacant + 1 : rows.length + 1;
  if (line > 1000) throw new WorkbookWriteError("Refund Links is full.", 422);
  const credit = index.get(refund.id)!;
  const original = purchase ? index.get(purchase.id) : null;
  const values = [
    refund.id,
    edit.purchase,
    Number(credit.cells[0]),
    refund.merchant,
    -refund.cents / 100,
    original ? Number(original.cells[0]) : "",
    purchase ? purchase.cents / 100 : "",
    purchase ? "High confidence" : "Unmatched",
    purchase ? "Owner confirmed" : "Owner unlinked",
  ];
  const requests = [updateRow(sheetId, line, 1, values)];
  // Leave the refund's evidence and unchanged hyperlinks intact. Never copy a sheet formula.
  if (found < 0) requests.push(updateRow(sheetId, line, 10, [String(credit.cells[13])]));
  if (edit.purchase !== refund.original)
    requests.push(updateRow(sheetId, line, 11, [String(original?.cells[13] ?? "")]));
  return {
    requests,
    audit: [refund.id, JSON.stringify(rows[found]?.slice(0, 9) ?? null), JSON.stringify(values)] as [
      string,
      string,
      string,
    ],
  };
}

export async function planRefund(access: WorkbookWriteAccess, tabs: WorkbookTab[], edit: RefundEdit) {
  const tab = tabs.find((t) => t.title === "Refund Links");
  if (!tab || tab.gridProperties.columnCount < 11)
    throw new WorkbookWriteError("Check Refund Links headers.", 422);
  const [[rows], [ledger], deleted, tracker] = await Promise.all([
    readSheetValues(access, [refundRange], "FORMULA"),
    readSheetValues(access, [TRANSACTION_RANGE]),
    readTransactionDeletions(access.token, tabs),
    edit.purchase ? readReimbursementTracker(access, tabs) : undefined,
  ]);
  if (tracker && (tracker.occupied || claimedCredits(tracker.overrides.values()).has(edit.refund))) {
    throw new WorkbookWriteError("Check reimbursement links and unlink this credit before confirming a refund.", 409);
  }
  return refundMutation(tab.sheetId, rows, indexTransactionsById(parseTransactions(ledger)), deleted, edit);
}
