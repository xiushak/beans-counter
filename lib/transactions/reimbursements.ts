import "server-only";

import { readReimbursementCharges } from "@/lib/planning/data";
import type { WorkbookWriteAccess } from "@/lib/workbook/access";
import { isUuid } from "@/lib/workbook/schema";
import {
  readSheetValues, updateRow, workbookTabs, WorkbookWriteError, type WorkbookReadAccess, type WorkbookTab,
} from "@/lib/workbook/sheets";
import { isCategoryTransactionId } from "./category-overrides";
import { indexTransactionsById, parseTransactions, TRANSACTION_RANGE, type ParsedTransaction } from "./data";
import { isTransactionDeleted } from "./deletion";
import { readTransactionDeletions } from "./deletion-workbook";
import {
  readReimbursementOverrides, reimbursementBalancesRange, reimbursementOverridesRange, reimbursementTabDefinition,
  validReimbursementAmounts, type ReimbursementEditPayload, type ReimbursementOverride, type TransactionReimbursement,
} from "./reimbursement-data";
import type { TransactionSummary } from "./types";

function isCharge(transaction: TransactionSummary) {
  return transaction.type === "Charge" && transaction.amountMinor > 0;
}

export function verifiedReimbursementCharges(transactions: readonly ParsedTransaction[]) {
  const charges = new Map<string, TransactionSummary>();
  for (const [id, transaction] of indexTransactionsById(transactions)) {
    if (transaction && isCharge(transaction.summary)) charges.set(id, transaction.summary);
  }
  return charges;
}

export async function readReimbursementTracker(access: WorkbookReadAccess, tabs: readonly WorkbookTab[]) {
  const tab = tabs.find(({ title }) => title === reimbursementTabDefinition.title);
  if (!tab) return { tab, overrides: new Map<string, ReimbursementOverride>(), nextRow: 2 };
  if (tab.gridProperties.rowCount < reimbursementTabDefinition.rowCount ||
      tab.gridProperties.columnCount < reimbursementTabDefinition.headers.length) {
    throw new WorkbookWriteError("The reimbursement tracking tab has unexpected dimensions.", 422);
  }
  const [rows] = await readSheetValues(access, [reimbursementOverridesRange], "FORMULA");
  const overrides = readReimbursementOverrides(rows);
  for (const { revision } of overrides.values()) {
    if (!isUuid(revision)) throw new WorkbookWriteError("The reimbursement tracking tab has an invalid revision.", 422);
  }
  return { tab, overrides, nextRow: rows.length + 1 };
}

export async function getTransactionReimbursement(
  accessToken: string,
  transactionId: string,
  canWrite: boolean,
  knownTabs?: readonly WorkbookTab[],
  verifiedSummary?: TransactionSummary,
): Promise<TransactionReimbursement | undefined> {
  const id = process.env.GOOGLE_SHEETS_SPREADSHEET_ID?.trim();
  if (!id || !isCategoryTransactionId(transactionId)) return;
  const access = { id, token: accessToken };
  try {
    const [tabs, [balanceRows, transactionRows]] = await Promise.all([
      knownTabs ?? workbookTabs(access),
      readSheetValues(access, verifiedSummary ? [reimbursementBalancesRange] : [reimbursementBalancesRange, TRANSACTION_RANGE]),
    ]);
    const charge = verifiedSummary ?? verifiedReimbursementCharges(parseTransactions(transactionRows)).get(transactionId);
    if (!charge || !isCharge(charge)) return;

    const { tab, overrides, nextRow } = await readReimbursementTracker(access, tabs);
    const override = overrides.get(transactionId);
    const matches = readReimbursementCharges(balanceRows).filter((row) => row.transactionId === transactionId);
    const existing = matches.length === 1 ? matches[0] : undefined;
    const manual = override?.expectedMinor != null;
    return {
      transactionId,
      revision: override?.revision ?? "",
      expectedMinor: manual ? override.expectedMinor : existing?.expected ?? null,
      receivedMinor: manual ? override.receivedMinor : existing?.received ?? null,
      canEdit: canWrite && !!tab && (override?.row ?? nextRow) <= reimbursementTabDefinition.rowCount &&
        matches.length < 2 && (!existing || existing.original === charge.amountMinor),
    };
  } catch {
    // Bad or unreadable reimbursement data does not make the transaction itself unreadable.
    return undefined;
  }
}

export async function planReimbursementEdit(
  access: WorkbookWriteAccess,
  tabs: WorkbookTab[],
  { requestId, payload }: { requestId: string; payload: ReimbursementEditPayload },
) {
  const { transactionId, expectedRevision, expectedMinor, receivedMinor } = payload;
  const [{ tab, overrides, nextRow }, [transactionRows, balanceRows], deletions] = await Promise.all([
    readReimbursementTracker(access, tabs).catch((error: unknown) => {
      if (error instanceof WorkbookWriteError) throw error;
      throw new WorkbookWriteError("The reimbursement tracking tab has unexpected data.", 422);
    }),
    readSheetValues(access, [TRANSACTION_RANGE, reimbursementBalancesRange]),
    readTransactionDeletions(access.token, tabs),
  ]);
  if (!tab) throw new WorkbookWriteError("Prepare the workbook in Settings before tracking reimbursements.", 422);
  if (isTransactionDeleted(deletions, transactionId)) {
    throw new WorkbookWriteError("Restore this transaction before changing its reimbursement.", 409);
  }

  const charge = verifiedReimbursementCharges(parseTransactions(transactionRows)).get(transactionId);
  if (!charge) throw new WorkbookWriteError("This charge could not be verified uniquely.", 409);
  const matches = readReimbursementCharges(balanceRows).filter((row) => row.transactionId === transactionId);
  if (matches.length > 1 || (matches.length === 1 && matches[0].original !== charge.amountMinor)) {
    throw new WorkbookWriteError("This charge’s workbook reimbursement balance could not be verified.", 409);
  }
  if (!validReimbursementAmounts(expectedMinor, receivedMinor) ||
      (expectedMinor ?? 0) > charge.amountMinor || receivedMinor > charge.amountMinor) {
    throw new WorkbookWriteError("Reimbursement amounts must be within the original charge.", 422);
  }

  const existing = overrides.get(transactionId);
  if ((existing?.revision ?? "") !== expectedRevision) {
    throw new WorkbookWriteError("The reimbursement changed. Reload it before saving.", 409);
  }
  const row = existing?.row ?? nextRow;
  if (row > reimbursementTabDefinition.rowCount) throw new WorkbookWriteError("The reimbursement tracking tab is full.", 422);

  const before = existing?.expectedMinor != null
    ? { expectedMinor: existing.expectedMinor, receivedMinor: existing.receivedMinor } : null;
  const after = expectedMinor === null ? null : { expectedMinor, receivedMinor };
  return {
    requests: [updateRow(tab.sheetId, row, 1, [transactionId, expectedMinor ?? "", receivedMinor, requestId])],
    audit: [transactionId, JSON.stringify(before), JSON.stringify(after)] as [string, string, string],
  };
}
