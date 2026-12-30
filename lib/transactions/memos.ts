import { CASH_RANGES } from "../planning/cash-flow";
import { readSheetValues, updateRow, WorkbookWriteError, type SheetRequest, type WorkbookReadAccess, type WorkbookTab } from "../workbook/sheets";
import { isUuid, type WorkbookEdit } from "../workbook/schema";
import { checkingTransactions } from "./checking";
import { indexTransactionsById, parseTransactions, TRANSACTION_RANGE, type ParsedTransaction } from "./data";
import { isCategoryTransactionId } from "./category-overrides";

const title = "Transaction Memos";
const headers = ["Transaction ID", "Memo", "Revision"];
const limit = 50001;

export function memoIndex(rows: readonly ParsedTransaction[]) {
  const index = indexTransactionsById(rows);
  const seen = new Set<string>();
  for (const row of rows) {
    const id = row.cells[11];
    if (!row.bank || typeof id !== "string" || !id.startsWith("bank-")) continue;
    index.set(id, seen.has(id) ? null : row);
    seen.add(id);
  }
  return index;
}

export async function readMemos(access: WorkbookReadAccess, tabs: readonly WorkbookTab[]) {
  const tab = tabs.find(t => t.title === title);
  const entries = new Map<string, { row: number; memo: string; revision: string }>();
  if (!tab) return { entries, tab, next: 2 };
  const [rows] = await readSheetValues(access, ["'Transaction Memos'!A1:C50001"], "FORMULA");
  if (!headers.every((header, i) => rows[0]?.[i] === header)) throw new WorkbookWriteError("Unexpected memo headers.", 422);
  for (const [i, [id, memo = "", revision]] of rows.slice(1).entries()) {
    if (!id && !memo && !revision) continue;
    if (typeof id !== "string" || typeof memo !== "string" || !isUuid(revision) || entries.has(id))
      throw new WorkbookWriteError("Invalid or duplicate memo.", 422);
    entries.set(id, { row: i + 2, memo, revision });
  }
  return { entries, tab, next: rows.length + 1 };
}

export async function planMemo(access: WorkbookReadAccess, tabs: WorkbookTab[],
  { payload, requestId }: Extract<WorkbookEdit, { type: "transaction.memo.set" }>) {
  const { id, key, expected, revision, memo } = payload;
  const bank = !isCategoryTransactionId(id);
  const [{ entries, tab, next }, [raw]] = await Promise.all([
    readMemos(access, tabs), readSheetValues(access, [bank ? CASH_RANGES[1] : TRANSACTION_RANGE]),
  ]);
  const source = memoIndex(bank ? checkingTransactions(raw) : parseTransactions(raw)).get(id);
  const prior = entries.get(id);
  if (!source || source.summary.key !== key || (prior?.revision ?? "") !== revision ||
      (prior?.memo ?? source.memo ?? "") !== expected)
    throw new WorkbookWriteError("The transaction or memo changed. Reload before saving.", 409);
  const row = prior?.row ?? next;
  if (row > (tab?.gridProperties.rowCount ?? limit)) throw new WorkbookWriteError("The memo table is full.", 422);
  const requests: SheetRequest[] = [];
  let sheetId = tab?.sheetId;
  if (sheetId === undefined) {
    sheetId = 1;
    const ids = new Set(tabs.map(t => t.sheetId));
    while (ids.has(sheetId)) sheetId++;
    requests.push({ addSheet: { properties: { sheetId, title, gridProperties: {
      rowCount: limit, columnCount: headers.length, frozenRowCount: 1,
    } } } }, updateRow(sheetId, 1, 1, headers));
  }
  requests.push(updateRow(sheetId, row, 1, [id, memo, requestId]));
  return { requests, audit: [id, expected, memo] as [string, string, string] };
}
