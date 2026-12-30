import { createHash } from "node:crypto";
import {
  readSheetValues,
  updateRow,
  WorkbookWriteError,
  type WorkbookTab,
  type WorkbookWriteAccess,
} from "../workbook/sheets";
import { isExpenseId, isExtraId } from "./expense-id";
import { extraExpenses } from "./expense-edits";
import { expenseIndex, indexTransactionsById, parseTransactions, TRANSACTION_RANGE, type ParsedTransaction } from "./data";
import { isTransactionDeleted, type TransactionDeletions } from "./deletion";
import { readTransactionDeletions } from "./deletion-workbook";
import { refundTarget, sameAccount, indexRefundLinks, refundHeaders } from "./refund-links";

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

export function refundEditor(id: string, rows: Rows, index: Index, deleted: TransactionDeletions, reserved: ReadonlySet<string> = new Set()) {
  const focus = index.get(id);
  if (!focus || (!focus.summary.cardEnding && !isExtraId(id)) || !headers.every((h, i) => rows[0]?.[i] === h) || rows.length > 1000) return;
  const links = indexRefundLinks(rows, index, deleted);
  const purchases = [],
    refunds = [];
  for (const [key, tx] of index) {
    if (!tx || !isExpenseId(key) || isTransactionDeleted(deleted, key)) continue;
    const s = tx.summary;
    if (!sameAccount(focus, tx)) continue;
    if (refundTarget(tx) && s.amountMinor > 0) purchases.push(choice(key, tx));
    if (s.type === "Credit" && s.amountMinor < 0) {
      const existing = rows.find((row) => row[0] === key);
      if (reserved.has(key) && !existing?.[1]) continue;
      if (existing && (rows.filter(row => row[0] === key).length !== 1 ||
          existing.slice(0, 9).some((v) => String(v).startsWith("=")))) continue;
      if (existing && !links.has(key) && (!existing[1] || existing[2] !== tx.cells[0] ||
          existing[3] !== s.merchant || typeof existing[4] !== "number" ||
          Math.round(existing[4] * 100) !== -s.amountMinor)) continue;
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
  reserved: ReadonlySet<string> = new Set(),
) {
  const editor = refundEditor(edit.id, rows, index, deleted, reserved);
  const refund = editor?.refunds.find((r) => r.id === edit.refund);
  const purchase = editor?.purchases.find((p) => p.id === edit.purchase);
  if (
    !editor ||
    editor.revision !== edit.revision ||
    !refund || (edit.purchase && reserved.has(edit.refund)) ||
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
  if (found < 0) requests.push(updateRow(sheetId, line, 10, [String(credit.cells[13] ?? "")]));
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

export async function planRefund(access: WorkbookWriteAccess, tabs: WorkbookTab[], edit: RefundEdit, reserved: ReadonlySet<string> = new Set()) {
  const tab = tabs.find((t) => t.title === "Refund Links");
  if (!tab || tab.gridProperties.columnCount < 11)
    throw new WorkbookWriteError("Check Refund Links headers.", 422);
  const [[rows], [ledger], deleted] = await Promise.all([
    readSheetValues(access, [refundRange], "FORMULA"),
    readSheetValues(access, [TRANSACTION_RANGE]),
    readTransactionDeletions(access.token, tabs),
  ]);
  const transactions = parseTransactions(ledger);
  if (isExtraId(edit.id)) transactions.push(...await extraExpenses(access, tabs));
  return refundMutation(tab.sheetId, rows, expenseIndex(transactions), deleted, edit, reserved);
}
