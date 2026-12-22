import "server-only";

import { readReportRanges } from "../sheets/client";
import {
  readSheetValues, updateRow, WorkbookWriteError, workbookTabs,
  type WorkbookReadAccess, type WorkbookTab, type WorkbookWriteAccess,
} from "../workbook/sheets";
import { isCategoryTransactionId } from "./category-overrides";
import { TRANSACTION_RANGE } from "./data";
import {
  canDeleteFromReports, filterDeletedReportRows, grossReportWithEmailRange, hasDeletedTransactions, netTransactionReportRange, parseTransactionDeletions,
  transactionDeletionTabDefinition, type TransactionDeletion, type TransactionDeletions,
} from "./deletion";

export { transactionDeletionTabDefinition };

const deletionRange = `'${transactionDeletionTabDefinition.title}'!A1:C${transactionDeletionTabDefinition.rowCount}`;
const reportIdentityRanges = [grossReportWithEmailRange, netTransactionReportRange, TRANSACTION_RANGE];

function findDeletionTab(tabs: WorkbookTab[]) {
  return tabs.find(({ title }) => title === transactionDeletionTabDefinition.title);
}

async function readDeletionTable(access: WorkbookReadAccess, tabs: WorkbookTab[]): Promise<{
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

export async function readTransactionDeletions(accessToken: string, existingTabs?: WorkbookTab[]) {
  const id = process.env.GOOGLE_SHEETS_SPREADSHEET_ID?.trim();
  if (!id || !accessToken || process.env.VERCEL_ENV === "preview") {
    throw new WorkbookWriteError("The transaction deletions could not be read.", 503);
  }
  const access = { id, token: accessToken };
  const tabs = existingTabs ?? await workbookTabs(access);
  return (await readDeletionTable(access, tabs)).deletions;
}

export async function getTransactionDeletion(
  access: WorkbookWriteAccess | null,
  transactionId: string,
  deletions: TransactionDeletions,
): Promise<TransactionDeletion | undefined> {
  if (!isCategoryTransactionId(transactionId)) return undefined;

  const current = deletions.rows.get(transactionId);
  const deleted = current?.deleted ?? false;
  let canEdit = false;
  if (access && deletions.prepared) {
    if (deleted) {
      canEdit = true;
    } else {
      try {
        const [gross, net, canonical] = await readSheetValues(access, reportIdentityRanges);
        canEdit = canDeleteFromReports(gross, net, canonical, transactionId);
      } catch {
        // Report identities must be verified before hiding a transaction.
      }
    }
  }
  return { transactionId, deleted, revision: current?.revision ?? "", canEdit, canRestore: deleted && canEdit };
}

type DeletionEdit = {
  requestId: string;
  payload: { transactionId: string; deleted: boolean; expectedRevision: string };
};

export async function planTransactionDeletion(access: WorkbookWriteAccess, tabs: WorkbookTab[], edit: DeletionEdit) {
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

  if (deleted) {
    const [gross, net, canonical] = await readSheetValues(access, reportIdentityRanges);
    if (!canDeleteFromReports(gross, net, canonical, transactionId)) {
      throw new WorkbookWriteError("The transaction could not be verified across the workbook reports.", 422);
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

export async function readDeletionAwareReportRanges(
  accessToken: string,
  reportRanges: string[],
): ReturnType<typeof readReportRanges> {
  const [report, deletions] = await Promise.all([
    readReportRanges(reportIdentityRanges, accessToken),
    readTransactionDeletions(accessToken),
  ]);
  if (!report.ok) {
    return report.reason === "workbook-data" && !hasDeletedTransactions(deletions)
      ? readReportRanges(reportRanges, accessToken)
      : report;
  }

  const [gross, net, canonical] = report.ranges;
  const filtered = filterDeletedReportRows(gross, net, canonical, deletions);
  return filtered ? { ok: true, ranges: [...filtered, canonical] } : { ok: false, reason: "workbook-data" };
}
