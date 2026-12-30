import "server-only";

import { chartToday } from "../charts/ranges";
import { CASH_RANGES, readActivity } from "../planning/cash-flow";
import { manualNetRows, readManual } from "./manual-ledger";
import { readDetails, expenseRows } from "./expense-edits";
import { isBankId } from "./expense-id";
import { checkingNetRows, checkingTransactions } from "./checking";
import { readReportRanges } from "../sheets/client";
import type { WorkbookEdit } from "../workbook/schema";
import {
  readSheetValues, updateRow, WorkbookReadError, WorkbookWriteError, workbookTabs,
  type WorkbookReadAccess, type WorkbookTab, type WorkbookWriteAccess,
} from "../workbook/sheets";
import { isCategoryTransactionId } from "./category-overrides";
import { expenseIndex, TRANSACTION_RANGE } from "./data";
import {
  canDeleteFromReports, filterDeletedReportRows, findDeletionSource, grossReportWithEmailRange, hasDeletedTransactions,
  matchesDeletionSnapshot, netTransactionReportRange, parseTransactionDeletions,
  transactionDeletionTabDefinition, type TransactionDeletion, type TransactionDeletions,
} from "./deletion";

export { transactionDeletionTabDefinition };

const deletionRange = `'${transactionDeletionTabDefinition.title}'!A1:C${transactionDeletionTabDefinition.rowCount}`;
const reportIdentityRanges = [grossReportWithEmailRange, netTransactionReportRange];

function findDeletionTab(tabs: readonly WorkbookTab[]) {
  return tabs.find(({ title }) => title === transactionDeletionTabDefinition.title);
}

async function readDeletionTable(access: WorkbookReadAccess, tabs: readonly WorkbookTab[]): Promise<{
  deletions: TransactionDeletions;
  nextRow?: number;
}> {
  const tab = findDeletionTab(tabs);
  if (!tab) return { deletions: { prepared: false, rows: new Map() } };

  if (tab.gridProperties.rowCount < transactionDeletionTabDefinition.rowCount ||
      tab.gridProperties.columnCount < transactionDeletionTabDefinition.headers.length) {
    throw new WorkbookWriteError("The transaction deletions tab has unexpected dimensions.", 422);
  }
  const [rows] = await readSheetValues(access, [deletionRange], "FORMULA");
  const deletions = parseTransactionDeletions(rows);
  if (!deletions) throw new WorkbookWriteError("The transaction deletions tab could not be verified.", 422);
  return { deletions, nextRow: rows.length + 1 };
}

export async function readTransactionDeletions(accessToken: string, existingTabs?: readonly WorkbookTab[]) {
  const id = process.env.GOOGLE_SHEETS_SPREADSHEET_ID?.trim();
  if (!id || !accessToken || process.env.VERCEL_ENV === "preview") {
    throw new WorkbookReadError("The transaction deletions could not be read.", "configuration");
  }
  const access = { id, token: accessToken };
  const tabs = existingTabs ?? await workbookTabs(access);
  return (await readDeletionTable(access, tabs)).deletions;
}

export async function getTransactionDeletion(
  access: WorkbookWriteAccess | null,
  transactionId: string,
  deletions: TransactionDeletions,
  canonical: readonly (readonly unknown[])[],
): Promise<TransactionDeletion | undefined> {
  if (!isCategoryTransactionId(transactionId) && !isBankId(transactionId)) return undefined;

  const current = deletions.rows.get(transactionId);
  const deleted = current?.deleted ?? false;
  let canEdit = false;
  const canRestore = Boolean(deleted && access && deletions.prepared);
  if (isBankId(transactionId)) canEdit = !!access && deletions.prepared && !deleted;
  else if (access && deletions.prepared && !deleted) {
    try {
      const [gross, net] = await readSheetValues(access, reportIdentityRanges);
      canEdit = canDeleteFromReports(gross, net, canonical, transactionId);
    } catch {
      // Report identities must be verified before hiding a transaction.
    }
  }
  return { transactionId, deleted, revision: current?.revision ?? "", canEdit, canRestore };
}

export async function planTransactionDeletion(access: WorkbookWriteAccess, tabs: WorkbookTab[],
  edit: Extract<WorkbookEdit, { type: "transaction.deletion.set" }>,
) {
  const { transactionId, deleted, expectedRevision } = edit.payload;
  const { deletions, nextRow } = await readDeletionTable(access, tabs);
  const tab = findDeletionTab(tabs);
  if (!tab || !deletions.prepared || !nextRow) {
    throw new WorkbookWriteError("Prepare the workbook in Settings before changing transaction deletions.", 422);
  }

  const current = deletions.rows.get(transactionId);
  if ((current?.revision ?? "") !== expectedRevision || (current?.deleted ?? false) === deleted) {
    throw new WorkbookWriteError("The transaction’s deletion state changed. Reload it before saving.", 409);
  }

  if (isBankId(transactionId)) {
    const [bank] = await readSheetValues(access, [CASH_RANGES[1]]);
    if (readActivity(bank, chartToday()).conflict) throw new WorkbookWriteError("Conflicting checking references.", 409);
    const tx = expenseIndex(checkingTransactions(bank)).get(transactionId);
    if (!tx || (edit.payload.deleted && !matchesDeletionSnapshot(tx.cells, edit.payload.expected)))
      throw new WorkbookWriteError("Checking transaction changed. Reload before saving.", 409);
  } else if (edit.payload.deleted) {
    const [gross, net, canonical] = await readSheetValues(access, [...reportIdentityRanges, TRANSACTION_RANGE]);
    const source = findDeletionSource(gross, net, canonical, transactionId);
    if (!source) {
      throw new WorkbookWriteError("The transaction could not be verified across the workbook reports.", 422);
    }
    if (!matchesDeletionSnapshot(source, edit.payload.expected)) {
      throw new WorkbookWriteError("The transaction details changed. Reload them before deleting.", 409);
    }
  }

  const row = current?.row ?? nextRow;
  if (row > transactionDeletionTabDefinition.rowCount) {
    throw new WorkbookWriteError("The transaction deletions tab is full.", 422);
  }
  return {
    requests: [updateRow(tab.sheetId, row, 1, [transactionId, deleted, edit.requestId])],
    audit: [transactionId, JSON.stringify(current?.deleted ?? false), JSON.stringify(deleted)] as [string, string, string],
  };
}

async function readLedgerState(token: string) {
  const access = { id: process.env.GOOGLE_SHEETS_SPREADSHEET_ID?.trim() ?? "", token };
  if (!access.id || !token || process.env.VERCEL_ENV === "preview")
    throw new WorkbookReadError("Workbook access unavailable.", "configuration");
  const tabs = await workbookTabs(access);
  const [deletions, ledger, details] = await Promise.all([readTransactionDeletions(token, tabs), readManual(access, tabs), readDetails(access, tabs)]);
  return { deletions, details: details.entries, manual: expenseRows(manualNetRows(ledger.entries), details.entries, deletions) };
}

async function readLegacyReport(ranges: string[], token: string, manual: unknown[][]): ReturnType<typeof readReportRanges> {
  const report = await readReportRanges(ranges, token);
  if (!report.ok || !manual.length) return report;
  return { ok: true, ranges: [report.ranges[0], [...report.ranges[1], ...manual]] };
}

export async function readDeletionAwareReportRanges(
  accessToken: string,
  reportRanges: string[],
): ReturnType<typeof readReportRanges> {
  const [report, deletionResult] = await Promise.all([
    readReportRanges([...reportIdentityRanges, TRANSACTION_RANGE, CASH_RANGES[1]], accessToken),
    readLedgerState(accessToken).then((state) => ({ ok: true, ...state }) as const, (error: unknown) => ({
      ok: false,
      reason: error instanceof WorkbookReadError ? error.reason : error instanceof WorkbookWriteError && error.status === 422
        ? "workbook-data" : "upstream",
    }) as const),
  ]);
  if (!report.ok) {
    return report.reason === "workbook-data" && deletionResult.ok && !hasDeletedTransactions(deletionResult.deletions)
      ? readLegacyReport(reportRanges, accessToken, deletionResult.manual)
      : report;
  }
  if (!deletionResult.ok) return deletionResult;

  const [gross, net, canonical, activity] = report.ranges;
  const filtered = filterDeletedReportRows(gross, net, canonical, deletionResult.deletions);
  if (!filtered) return { ok: false, reason: "workbook-data" };
  return { ok: true, ranges: [filtered[0], [...filtered[1], ...expenseRows(checkingNetRows(activity), deletionResult.details, deletionResult.deletions), ...deletionResult.manual], canonical] };
}
