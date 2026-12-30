import "server-only";

import { readReimbursementCharges } from "../planning/data";
import { editMarkerColumn, editMarkerHeader, hasAmbiguousSource, MONTH_REGISTRY_RANGE, parseWorkbookLocator,
  recordIdColumn, resolveRegisteredMonth, validateEditSnapshot, type ParsedTransaction } from "../transactions/data";
import { readMemos } from "../transactions/memos";
import { reimbursementBalancesRange, reimbursementTabDefinition, transactionReimbursement } from "../transactions/reimbursement-data";
import { readReimbursementTracker, verifiedReimbursementCharges } from "../transactions/reimbursements";
import { readSheetValues, type WorkbookTab, type WorkbookWriteAccess } from "../workbook/sheets";
import type { BulkSnapshot } from "./bulk";

// Avoid one full transaction detail load (including all receipt candidates) per selection.
export async function bulkSnapshots(access: WorkbookWriteAccess, tabs: WorkbookTab[], mode: "tags" | "reimbursement",
  ledger: ParsedTransaction[], active: ParsedTransaction[]): Promise<BulkSnapshot[]> {
  if (!active.length) return [];
  if (mode === "reimbursement") {
    const [tracker, [rows]] = await Promise.all([
      readReimbursementTracker(access, tabs), readSheetValues(access, [reimbursementBalancesRange]),
    ]);
    const balances = readReimbursementCharges(rows);
    const charges = verifiedReimbursementCharges(ledger);
    let capacity = tracker.tab ? reimbursementTabDefinition.rowCount - tracker.nextRow + 1 : 0;
    return active.flatMap(({ summary, cells }) => {
      const id = cells[11];
      if (typeof id !== "string" || charges.get(id) !== summary || tracker.overrides.has(id) || balances.has(id) || capacity <= 0) return [];
      capacity--;
      return [{ ...summary, reimbursement: transactionReimbursement(id, summary.amountMinor, [], undefined, true) }];
    });
  }

  const column = recordIdColumn(process.env.BUDGET_RECORD_ID_COLUMN);
  if (!column || column === editMarkerColumn) return [];
  const [[registry], memos] = await Promise.all([
    readSheetValues(access, [MONTH_REGISTRY_RANGE]), readMemos(access, tabs),
  ]);
  const targets = active.flatMap(tx => {
    const id = tx.cells[11];
    const locator = parseWorkbookLocator(tx.cells[12], access.id);
    if (!locator || hasAmbiguousSource(tx, ledger) || (typeof id === "string" && memos.entries.has(id))) return [];
    const sheet = resolveRegisteredMonth(registry, locator.sheetId);
    return sheet ? [{ tx, sheet, row: locator.row }] : [];
  });
  const ranges = targets.map(({ sheet, row }) => {
    const prefix = "'" + sheet + "'!";
    return ["B5:O5", "B" + row + ":O" + row, column + "5", column + row, editMarkerColumn + "5"].map(range => prefix + range);
  });
  const values = await readSheetValues(access, ranges.flat());
  return targets.flatMap(({ tx, sheet }, i) => {
    const start = i * ranges[i].length;
    const [headers, canonical, idHeader, idValue, markerHeader] = values.slice(start, start + ranges[i].length);
    if (markerHeader[0]?.[0] !== editMarkerHeader) return [];
    const snapshot = validateEditSnapshot(tx.cells, headers, canonical, idHeader, idValue);
    if (!snapshot) return [];
    const { recordId, identity, fields } = snapshot;
    return [{ ...tx.summary, editor: { recordId, identity, sheet, fields: { tags: fields.tags } } }];
  });
}
