import { allocationTab, type ReceiptShare } from "./reimbursement-data";
import { updateRow, WorkbookWriteError, type SheetRequest, type WorkbookTab } from "../workbook/sheets";

// The tracker and this table are changed in the same Sheets batch and share the request revision.
export function allocationRequests(
  tabs: readonly WorkbookTab[], rows: readonly (readonly unknown[])[] | undefined,
  transactionId: string, revision: string, shares: ReceiptShare[],
): SheetRequest[] {
  const tab = tabs.find(t => t.title === allocationTab.title);
  const requests: SheetRequest[] = [];
  let sheetId = tab?.sheetId;
  if (sheetId === undefined) {
    if (!shares.length) return [];
    sheetId = 1;
    const ids = new Set(tabs.map(t => t.sheetId));
    while (ids.has(sheetId)) sheetId++;
    requests.push({ addSheet: { properties: { sheetId, title: allocationTab.title,
      gridProperties: { rowCount: allocationTab.rowCount, columnCount: 4, frozenRowCount: 1 } } } },
      updateRow(sheetId, 1, 1, allocationTab.headers));
  } else if (!rows || !allocationTab.headers.every((h,i) => rows[0]?.[i] === h)) {
    throw new WorkbookWriteError("Reload the allocation table before saving.", 409);
  }

  const owned: number[] = [], free: number[] = [];
  const table = rows ?? [allocationTab.headers];
  for (let i = 1; i < table.length; i++) {
    const row = table[i];
    if (row[0] === transactionId) owned.push(i + 1);
    else if (row.every(cell => cell === "" || cell == null)) free.push(i + 1);
  }
  const lines = [...owned, ...free];
  let next = table.length + 1;
  for (let i = 0; i < Math.max(owned.length, shares.length); i++) {
    const line = lines[i] ?? next++;
    if (line > allocationTab.rowCount) throw new WorkbookWriteError("The receipt allocation table is full.", 422);
    const share = shares[i];
    requests.push(updateRow(sheetId, line, 1, share
      ? [transactionId, share.creditId, share.cents, revision] : ["", "", "", ""]));
  }
  return requests;
}
