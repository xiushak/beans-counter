import { createHash } from "node:crypto";
import { chartToday } from "../charts/ranges";
import { CASH_RANGES, readActivity } from "../planning/cash-flow";
import { categoryRuleOptions } from "../review/merchant-rules";
import { isUuid, parseWorkbookEdit, type WorkbookEdit } from "../workbook/schema";
import { readSheetValues, updateRow, WorkbookWriteError, type SheetRequest, type WorkbookReadAccess, type WorkbookTab } from "../workbook/sheets";
import { checkingTransactions } from "./checking";
import { expenseIndex, type ParsedTransaction } from "./data";
import { isTransactionDeleted, type TransactionDeletions } from "./deletion";
import { isBankId, isExtraId } from "./expense-id";
import { manualTransaction, readManual } from "./manual-ledger";
import type { Allocation } from "./splits";

const title = "Expense Details";
const headers = ["Expense ID", "Category", "Subcategory", "Split JSON", "Revision"];
const limit = 5001;
type Detail = { category: string; subcategory: string; parts: Allocation[]; revision: string; row: number };
type Details = Map<string, Detail>;

export function parseDetails(rows: readonly (readonly unknown[])[]) {
  const entries: Details = new Map();
  const error = new WorkbookWriteError("Check Expense Details headers, revisions and splits.", 422);
  if (rows.length > limit || !headers.every((v,i) => v === rows[0]?.[i])) throw error;
  for (const [i, cells] of rows.slice(1).entries()) {
    if (cells.every(v => v == null || v === "")) continue;
    const [id, category = "", subcategory = "", json, revision] = cells;
    if (!isExtraId(id) || entries.has(id) || !isUuid(revision) || typeof json !== "string" ||
        typeof category !== "string" || typeof subcategory !== "string" ||
        [category, subcategory].some(s => s.startsWith("=")) || (!isBankId(id) && (category || subcategory))) throw error;
    let parts: unknown;
    try { parts = JSON.parse(json); } catch { throw error; }
    const parsed = parseWorkbookEdit({ requestId: revision, type: "transaction.split.set",
      payload: { id, revision: "0".repeat(64), parts } });
    if (parsed?.type !== "transaction.split.set") throw error;
    entries.set(id, { row: i + 2, category, subcategory, revision, parts: parsed.payload.parts });
  }
  return entries;
}

export async function readDetails(access: WorkbookReadAccess, tabs: readonly WorkbookTab[]) {
  const tab = tabs.find(t => t.title === title);
  if (tab && (tab.gridProperties.rowCount !== limit || tab.gridProperties.columnCount !== headers.length))
    throw new WorkbookWriteError("Unexpected Expense Details dimensions.", 422);
  const [rows] = tab ? await readSheetValues(access, ["'Expense Details'!A1:E5001"], "FORMULA") : [[headers]];
  return { entries: parseDetails(rows), next: rows.length + 1, tab };
}

export async function extraExpenses(access: WorkbookReadAccess, tabs: readonly WorkbookTab[]) {
  const [[activity], ledger] = await Promise.all([
    readSheetValues(access, [CASH_RANGES[1]]), readManual(access, tabs),
  ]);
  if (readActivity(activity, chartToday()).conflict) throw new WorkbookWriteError("Conflicting checking references.", 409);
  return [...checkingTransactions(activity), ...Array.from(ledger.entries.values(), ({ entry }) => manualTransaction(entry))];
}

export function applyDetails(tx: ParsedTransaction, entries: Details) {
  const id = String(tx.cells[11]);
  const entry = entries.get(id);
  if (entry?.category && tx.bank) {
    tx.summary.category = entry.category;
    tx.summary.subcategory = entry.subcategory || undefined;
  }
  const parts = entry?.parts ?? [];
  const revision = createHash("sha256").update(JSON.stringify([tx.cells, entry])).digest("hex");
  return { override: { category: entry?.category ?? "", subcategory: entry?.subcategory ?? "", revision: entry?.revision ?? "" },
    split: { id, revision, parts } };
}

export function validParts(parts: Allocation[], cents: number) {
  return parts.length >= 2 && parts.every(p => Math.sign(p.cents) === Math.sign(cents)) &&
    parts.reduce((sum,p) => sum + p.cents, 0) === cents;
}

export function expenseRows(rows: unknown[][], entries: Details, deletions: TransactionDeletions) {
  return rows.flatMap(row => {
    if (isTransactionDeleted(deletions, row[9])) return [];
    const edit = entries.get(String(row[9]));
    if (!edit) return [row];
    const result = [...row];
    if (edit.category) [result[6], result[7]] = [edit.category, edit.subcategory];
    // Stale allocations never change the total after a correction to a source amount.
    if (!validParts(edit.parts, Math.round(Number(row[4]) * 100))) return [result];
    return edit.parts.map(p => {
      const split = [...result];
      split[4] = split[12] = p.cents / 100;
      [split[6], split[7], split[8]] = [p.category, p.subcategory, p.tag];
      return split;
    });
  });
}

export async function planExpenseDetails(access: WorkbookReadAccess, tabs: WorkbookTab[],
  edit: Extract<WorkbookEdit, { type: "transaction.category.set" | "transaction.split.set" }>,
  ranges: string[], deletions: TransactionDeletions) {
  const id = edit.type === "transaction.category.set" ? edit.payload.transactionId : edit.payload.id;
  const [details, expenses, [settings, additions]] = await Promise.all([
    readDetails(access, tabs), extraExpenses(access, tabs), readSheetValues(access, ranges),
  ]);
  const tx = expenseIndex(expenses).get(id);
  const stale = new WorkbookWriteError("Expense or allocation changed. Reload before saving.", 409);
  if (!tx || isTransactionDeleted(deletions, id)) throw stale;
  const current = applyDetails(tx, details.entries);
  let { category, subcategory } = current.override;
  let { parts } = current.split;
  const options = categoryRuleOptions(settings, additions);
  const allowed = (c: string, s: string) => options.some(o => o.category === c && (!s || o.subcategories.includes(s)));
  if (edit.type === "transaction.category.set") {
    if (!tx.bank || current.override.revision !== edit.payload.expectedRevision) throw stale;
    ({ category, subcategory } = edit.payload);
    if (category && !allowed(category, subcategory)) throw new WorkbookWriteError("Check category choices.", 422);
  } else {
    if (edit.payload.revision !== current.split.revision) throw stale;
    parts = edit.payload.parts;
    if (parts.length && (!validParts(parts, tx.summary.amountMinor) || parts.some(p => !allowed(p.category, p.subcategory))))
      throw new WorkbookWriteError("Check split categories, signs and total.", 422);
  }
  const row = details.entries.get(id)?.row ?? details.next;
  const json = JSON.stringify(parts);
  if (row > limit || json.length > 49000) throw new WorkbookWriteError("No room for these allocations.", 422);
  const requests: SheetRequest[] = [];
  let sheetId = details.tab?.sheetId;
  if (sheetId === undefined) {
    const used = new Set(tabs.map(t => t.sheetId));
    sheetId = 1;
    while (used.has(sheetId)) sheetId++;
    requests.push({ addSheet: { properties: { title, sheetId, gridProperties: {
      rowCount: limit, columnCount: headers.length, frozenRowCount: 1,
    } } } }, updateRow(sheetId, 1, 1, headers));
  }
  requests.push(updateRow(sheetId, row, 1, [id, category, subcategory, json, edit.requestId]));
  const audit: [string, string, string] = [id, JSON.stringify(details.entries.get(id) ?? null),
    JSON.stringify({ category, subcategory, parts })];
  return { requests, audit };
}
