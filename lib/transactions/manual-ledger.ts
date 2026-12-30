import { createHash } from "node:crypto";
import { isUuid, parseManualEntry, type ManualEntry } from "../workbook/schema";
import { readSheetValues, WorkbookWriteError, type WorkbookReadAccess, type WorkbookTab } from "../workbook/sheets";
import { parseTransactions, TRANSACTION_HEADER, type ParsedTransaction } from "./data";

export const manualTitle = "Manual Transactions";
export const manualHeaders = ["ID", "Date", "Merchant", "Cents", "Category", "Subcategory", "Memo", "Tags", "Account", "Deleted", "Revision"];
export const manualCapacity = 5001;

export function manualValues(entry: ManualEntry) {
  return [entry.id, entry.date, entry.merchant, entry.refund ? -entry.cents : entry.cents, entry.category, entry.subcategory,
    entry.memo, entry.tags, entry.account, entry.deleted, entry.revision];
}

export function parseManualRows(rows: readonly (readonly unknown[])[]) {
  if (rows.length > manualCapacity || !manualHeaders.every((name, index) => rows[0]?.[index] === name))
    throw new WorkbookWriteError("Unexpected manual transaction table.", 422);
  const entries = new Map<string, { row: number; entry: ManualEntry }>();
  for (const [i, cells] of rows.slice(1).entries()) {
    if (cells.every(cell => cell == null || cell === "")) continue;
    const [id, date, merchant, cents, category, subcategory = "", memo = "", tags = "", account, deleted, revision] = cells;
    const entry = parseManualEntry({ id, date, merchant, ...(typeof cents === "number" && cents < 0 ? { refund: true, cents: -cents } : { cents }), category, subcategory, memo, tags, account, deleted, revision });
    if (!entry || !isUuid(entry.revision) || entries.has(entry.id))
      throw new WorkbookWriteError("Invalid or duplicate manual transaction ID or row.", 422);
    entries.set(entry.id, { row: i + 2, entry });
  }
  return entries;
}

export async function readManual(access: WorkbookReadAccess, tabs: readonly WorkbookTab[]) {
  const tab = tabs.find(t => t.title === manualTitle);
  if (tab && (tab.gridProperties.rowCount !== manualCapacity || tab.gridProperties.columnCount !== manualHeaders.length))
    throw new WorkbookWriteError("Unexpected manual transaction dimensions.", 422);
  const [rows] = tab ? await readSheetValues(access, ["'Manual Transactions'!A1:K5001"], "FORMULA") : [[manualHeaders]];
  return { tab, next: rows.length + 1, entries: parseManualRows(rows) };
}

export function manualTransaction(entry: ManualEntry): ParsedTransaction {
  const id = "manual-" + entry.id;
  const [transaction] = parseTransactions([TRANSACTION_HEADER, [
    Date.parse(entry.date) / 86400000 + 25569, "", entry.account, "", entry.merchant, entry.refund ? "Credit" : "Manual",
    (entry.refund ? -entry.cents : entry.cents) / 100, entry.deleted ? "Deleted" : entry.refund ? "Manual refund" : "Manual expense", entry.category, entry.subcategory,
    entry.tags, id, "", "", "", entry.memo,
  ]]);
  // The app-owned UUID does not move when amount, merchant or date are corrected.
  transaction.summary.key = createHash("sha256").update(id).digest("base64url");
  return { ...transaction, manual: entry };
}

export function manualNetRows(entries: ReturnType<typeof parseManualRows>) {
  return Array.from(entries.values()).flatMap(({ entry }) => {
    if (entry.deleted) return [];
    const { cells, summary } = manualTransaction(entry);
    return [[cells[0], entry.account, entry.merchant, summary.type, cells[6], summary.status,
      entry.category, entry.subcategory, entry.tags, cells[11], "", "", cells[6], summary.key]];
  });
}
