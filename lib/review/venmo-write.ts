import { receiptUsage } from "../transactions/reimbursement-credits";
import { eventId } from "../transactions/checking";
import { categoryRuleOptions } from "./merchant-rules";
import { indexTransactionsById, parseTransactions, TRANSACTION_RANGE } from "../transactions/data";
import { readTransactionDeletions } from "../transactions/deletion-workbook";
import { readReimbursementTracker } from "../transactions/reimbursements";
import type { WorkbookEdit } from "../workbook/schema";
import { readSheetValues, updateRow, WorkbookWriteError, type WorkbookTab, type WorkbookWriteAccess } from "../workbook/sheets";
import { venmoCategories, venmoQueue, venmoRange } from "./venmo";

type Decision = Extract<WorkbookEdit, { type: "venmo.resolve" }>["payload"];

export async function planVenmo(access: WorkbookWriteAccess, tabs: WorkbookTab[], decision: Decision, sheetId: number, categoryRanges: string[]) {
  const [[rows, categories, raw, settings, additions], deletions] = await Promise.all([
    readSheetValues(access, [venmoRange, venmoCategories, TRANSACTION_RANGE, ...categoryRanges]),
    readTransactionDeletions(access.token, tabs),
  ]);
  const transactions = indexTransactionsById(parseTransactions(raw));
  const queue = venmoQueue(rows, categories, transactions, deletions);
  const { id, revision, treatment, category, subcategory = "", charge } = decision;
  const option = categoryRuleOptions(settings, additions).find(item => item.category === category);
  const item = queue.items.find(entry => entry.id === id && entry.revision === revision);
  const conflict = new WorkbookWriteError("Venmo activity changed. Refresh before saving.", 409);
  if (!item) throw conflict;
  if (treatment === "Spending" && (item.direction !== "Paid" || !option || (subcategory && !option.subcategories.includes(subcategory)) || raw.length >= 3996))
    throw new WorkbookWriteError("Check the payment direction, category and workbook capacity.", 422);
  if (treatment === "Other receipt" && item.direction !== "Received") throw conflict;
  const tracker = await readReimbursementTracker(access, tabs);
  if (receiptUsage(tracker.overrides).has(eventId("venmo", id))) throw conflict;
  if (treatment === "Reimbursement") {
    const original = queue.charges.find(c => c.id === charge);
    if (item.direction !== "Received" || !original || original.date > item.date) throw conflict;
    const linked = rows.filter(r => r[8] === "Reimbursement" && r[9] === charge)
      .reduce((sum, r) => sum + Math.round(Number(r[3]) * 100), 0);
    const [manual] = await readSheetValues(access, ["'Reimbursements'!M7:O200"]);
    const manualRows = manual.filter(r => r[0] === charge);
    const paid = linked + Math.round(Number(manualRows[0]?.[2] ?? 0) * 100);
    if (manualRows.length > 1 || tracker.overrides.has(charge) || !Number.isSafeInteger(paid) ||
        paid < 0 || paid + item.amount > original.amountMinor)
      throw new WorkbookWriteError("Check existing repayments or manual overrides in Reimbursements before linking.", 422);
  }
  // Re-read literal cells immediately before planning the write. Preserve suggestions and notes.
  const [literal] = await readSheetValues(access, ["'Venmo Activity'!A" + item.row + ":N" + item.row], "FORMULA");
  if (JSON.stringify(literal[0]) !== JSON.stringify(rows[item.row - 6].slice(0, 14))) throw conflict;
  const audit: [string, string, string] = [id, "Review", JSON.stringify({ treatment, category, subcategory, charge })];
  return { audit, requests: [updateRow(sheetId, item.row, 7, [category, subcategory, treatment, charge])] };
}
