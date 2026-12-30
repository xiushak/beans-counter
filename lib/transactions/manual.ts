import { CASH_RANGES } from "../planning/cash-flow";
import { categoryRuleOptions } from "../review/merchant-rules";
import type { WorkbookEdit } from "../workbook/schema";
import { readSheetValues, updateRow, WorkbookWriteError, type SheetRequest, type WorkbookTab, type WorkbookWriteAccess } from "../workbook/sheets";
import { checkingTransactions } from "./checking";
import { parseTransactions, TRANSACTION_RANGE } from "./data";
import { isTransactionDeleted } from "./deletion";
import { readTransactionDeletions } from "./deletion-workbook";
import { possibleMatch } from "./duplicates";
import { manualCapacity, manualHeaders, manualTitle, manualTransaction, manualValues, readManual } from "./manual-ledger";

type ManualEdit = Extract<WorkbookEdit, { type: "transaction.manual.set" }>;

export function manualChange(ledger: Awaited<ReturnType<typeof readManual>>, edit: ManualEdit) {
  const { entry } = edit.payload;
  const previous = ledger.entries.get(entry.id);
  if ((previous?.entry.revision ?? "") !== entry.revision || (!previous && entry.deleted))
    throw new WorkbookWriteError("Manual expense changed. Reload before saving.", 409);
  const row = previous?.row ?? ledger.next;
  if (row > manualCapacity) throw new WorkbookWriteError("Manual Transactions is full.", 422);
  // State changes preserve the recorded amount and description.
  const saved = previous && previous.entry.deleted !== entry.deleted
    ? { ...previous.entry, deleted: entry.deleted, revision: edit.requestId }
    : { ...entry, revision: edit.requestId };
  if (saved.deleted && previous?.entry.deleted) throw new WorkbookWriteError("This expense is already deleted.", 409);
  return { saved, previous: previous?.entry, row };
}

export async function planManual(access: WorkbookWriteAccess, tabs: WorkbookTab[], edit: ManualEdit, ranges: string[]) {
  const ledger = await readManual(access, tabs);
  const { saved, previous, row } = manualChange(ledger, edit);
  if (previous && saved.refund !== previous.refund)
    throw new WorkbookWriteError("A saved entry cannot switch between purchase and refund.", 422);
  if (!saved.deleted) {
    const [settings, additions] = await readSheetValues(access, ranges);
    const category = categoryRuleOptions(settings, additions).find(option => option.category === saved.category);
    if (!category || (saved.subcategory && !category.subcategories.includes(saved.subcategory)))
      throw new WorkbookWriteError("Choose an existing category and subcategory.", 422);

    if (!edit.payload.confirmDuplicate) {
      const [[raw, activity], deletions] = await Promise.all([
        readSheetValues(access, [TRANSACTION_RANGE, CASH_RANGES[1]]),
        readTransactionDeletions(access.token, tabs),
      ]);
      const rows = [...parseTransactions(raw), ...checkingTransactions(activity),
        ...Array.from(ledger.entries.values(), ({ entry }) => manualTransaction(entry))];
      const draft = manualTransaction(saved).summary;
      const match = rows.find(tx => !isTransactionDeleted(deletions, tx.cells[11]) && possibleMatch(draft, tx.summary));
      if (match) throw new WorkbookWriteError(
        "Possible duplicate. A matching merchant and amount were already recorded on " + match.summary.date +
        ". Check Transactions before recording both.", 409);
    }
  }

  const requests: SheetRequest[] = [];
  let sheetId = ledger.tab?.sheetId;
  if (sheetId === undefined) {
    const ids = new Set(tabs.map(tab => tab.sheetId));
    sheetId = 1;
    while (ids.has(sheetId)) sheetId++;
    requests.push({ addSheet: { properties: { sheetId, title: manualTitle, gridProperties: {
      rowCount: manualCapacity, columnCount: manualHeaders.length, frozenRowCount: 1,
    } } } }, updateRow(sheetId, 1, 1, manualHeaders));
  }
  requests.push(updateRow(sheetId, row, 1, manualValues(saved)));
  const audit: [string, string, string] = ["manual-" + saved.id, previous ? JSON.stringify(previous) : "", JSON.stringify(saved)];
  return { requests, audit };
}
