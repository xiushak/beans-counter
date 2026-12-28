import { createHash } from "node:crypto";
import { SPLIT_HEADERS } from "../planning/data";
import { categoryRuleOptions, type RuleCategory } from "../review/merchant-rules";
import {
  readSheetValues,
  updateRow,
  WorkbookWriteError,
  type WorkbookWriteAccess,
  type WorkbookTab,
} from "../workbook/sheets";
import { parseTransactions, indexTransactionsById, TRANSACTION_RANGE, type ParsedTransaction } from "./data";
import { hasCategoryEmail } from "./category-overrides";
import { isTransactionDeleted } from "./deletion";
import { readTransactionDeletions } from "./deletion-workbook";

export const splitRange = "'Transaction Review'!R6:W206";
type Rows = readonly (readonly unknown[])[];
export type Allocation = { cents: number; category: string; subcategory: string; tag: string };
export type SplitEdit = { id: string; revision: string; parts: Allocation[] };

function usable(row: readonly unknown[], line: number) {
  const formula = row[5];
  return (
    typeof formula === "string" &&
    formula.startsWith("=IF(R" + line + '=""') &&
    formula.includes('"Ready"') &&
    formula.includes("$R$7:$R$206") &&
    formula.includes("$S$7:$S$206") &&
    formula.includes("AN6:AN4000") &&
    !row.slice(0, 5).some((cell) => typeof cell === "string" && cell.startsWith("="))
  );
}

export function splitSnapshot(tx: ParsedTransaction, rows: Rows, report: unknown) {
  const id = tx.cells[11];
  if (
    !hasCategoryEmail(id, tx.cells[13]) ||
    !tx.summary.amountMinor ||
    !SPLIT_HEADERS.every((h, i) => rows[0]?.[i] === h) ||
    typeof report !== "string" ||
    !report.startsWith("=") ||
    !report.includes("'Transaction Review'!R7:V206") ||
    !report.includes("'Transaction Review'!W7:W206") ||
    !report.includes('"Ready"')
  )
    return;
  const parts: Allocation[] = [],
    occupied: number[] = [],
    free: number[] = [];
  for (let i = 1; i < rows.length && i <= 200; i++) {
    const row = rows[i],
      line = i + 6;
    const valid = usable(row, line);
    if (row[0] === id) {
      if (!valid || typeof row[1] !== "number" || Math.abs(row[1] * 100 - Math.round(row[1] * 100)) > 1e-6) return;
      occupied.push(line);
      parts.push({
        cents: Math.round(row[1] * 100),
        category: String(row[2] ?? ""),
        subcategory: String(row[3] ?? ""),
        tag: String(row[4] ?? ""),
      });
    } else if (valid && row.slice(0, 5).every((v) => v == null || v === "")) free.push(line);
  }
  // A report or validation formula can change without changing the literal allocations.
  const formulas = rows.slice(1).map(row => row[5]);
  const revision = createHash("sha256")
    .update(JSON.stringify([tx.cells.slice(0, 12), parts, occupied, formulas, report]))
    .digest("hex");
  return { id, revision, parts, occupied, free };
}

export function splitMutation(
  sheetId: number,
  tx: ParsedTransaction,
  rows: Rows,
  report: unknown,
  options: RuleCategory[],
  edit: SplitEdit,
  ledgerCount: number,
) {
  const current = splitSnapshot(tx, rows, report);
  if (!current || edit.id !== current.id || edit.revision !== current.revision) {
    throw new WorkbookWriteError("The transaction or split changed. Reload before saving.", 409);
  }
  const { parts } = edit;
  const amount = tx.summary.amountMinor;
  if (
    parts.length === 1 ||
    (!parts.length && !current.parts.length) ||
    (parts.length && parts.reduce((sum, p) => sum + p.cents, 0) !== amount) ||
    parts.some(
      (p) =>
        !Number.isSafeInteger(p.cents) ||
        Math.sign(p.cents) !== Math.sign(amount) ||
        !options.some(
          (o) => o.category === p.category && (!p.subcategory || o.subcategories.includes(p.subcategory)),
        ),
    )
  ) {
    throw new WorkbookWriteError("Check category choices, signs and split total.", 422);
  }
  const lines = [...current.occupied, ...current.free];
  const counts = new Map<unknown, number>();
  for (const [id] of rows.slice(1)) if (id && id !== edit.id) counts.set(id, (counts.get(id) ?? 0) + 1);
  const extra = [...counts.values()].reduce((sum, n) => sum + n - 1, 0);
  if (parts.length > lines.length || (parts.length && ledgerCount + extra + parts.length - 1 > 3995)) {
    throw new WorkbookWriteError("No room for this split in Transaction Review or Budget Data.", 422);
  }
  const requests = lines.slice(0, Math.max(parts.length, current.occupied.length)).map((line, i) => {
    const part = parts[i];
    return updateRow(
      sheetId,
      line,
      18,
      part ? [edit.id, part.cents / 100, part.category, part.subcategory, part.tag] : ["", "", "", "", ""],
    );
  });
  return {
    requests,
    audit: [edit.id, JSON.stringify(current.parts), JSON.stringify(parts)] as [string, string, string],
  };
}

export async function planSplit(
  access: WorkbookWriteAccess,
  tabs: WorkbookTab[],
  edit: SplitEdit,
  categories: string[],
) {
  const tab = tabs.find((t) => t.title === "Transaction Review");
  if (!tab) throw new WorkbookWriteError("Transaction Review is missing.", 422);
  const [[ledger, settings, additions], [rows, report], deleted] = await Promise.all([
    readSheetValues(access, [TRANSACTION_RANGE, ...categories]),
    readSheetValues(access, [splitRange, "'Budget Data'!S6"], "FORMULA"),
    readTransactionDeletions(access.token, tabs),
  ]);
  const tx = indexTransactionsById(parseTransactions(ledger)).get(edit.id);
  if (!tx || isTransactionDeleted(deleted, edit.id))
    throw new WorkbookWriteError("Check the transaction identity.", 409);
  return splitMutation(
    tab.sheetId,
    tx,
    rows,
    report[0]?.[0],
    categoryRuleOptions(settings, additions),
    edit,
    ledger.length - 1,
  );
}
