import "server-only";

import { chartToday } from "../charts/ranges";
import { CASH_RANGES } from "../planning/cash-flow";
import { venmoRange } from "../review/venmo";
import { availableCredits, receiptChoices } from "./reimbursement-credits";

import { readReimbursementCharges } from "@/lib/planning/data";
import type { WorkbookWriteAccess } from "@/lib/workbook/access";
import { isUuid } from "@/lib/workbook/schema";
import {
  readSheetValues, updateRow, WorkbookWriteError, type WorkbookReadAccess, type WorkbookTab,
} from "@/lib/workbook/sheets";
import { isCategoryTransactionId } from "./category-overrides";
import { indexTransactionsById, parseTransactions, TRANSACTION_RANGE, type ParsedTransaction } from "./data";
import { isTransactionDeleted, type TransactionDeletions } from "./deletion";
import { readTransactionDeletions } from "./deletion-workbook";
import {
  creditHeader, isReimbursementAmount, planReimbursementChange, readReimbursementOverrides, reimbursementBalancesRange,
  reimbursementOverridesRange, reimbursementTabDefinition, transactionReimbursement,
  type ReimbursementEditPayload, type ReimbursementOverride, type TransactionReimbursement,
} from "./reimbursement-data";
import type { TransactionSummary } from "./types";

async function readReceipts(access: WorkbookReadAccess) {
  const [bank, venmo] = await readSheetValues(access, [CASH_RANGES[1], venmoRange]);
  return receiptChoices(bank, venmo, chartToday());
}

function isCharge(transaction: TransactionSummary) {
  return transaction.type === "Charge" && isReimbursementAmount(transaction.amountMinor) && transaction.amountMinor > 0;
}

export function verifiedReimbursementCharges(transactions: readonly ParsedTransaction[]) {
  const charges = new Map<string, TransactionSummary>();
  for (const [id, transaction] of indexTransactionsById(transactions)) {
    if (isCategoryTransactionId(id) && transaction && isCharge(transaction.summary)) charges.set(id, transaction.summary);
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
  const wide = tab.gridProperties.columnCount >= 5;
  const range = wide ? reimbursementOverridesRange.replace(":D", ":E") : reimbursementOverridesRange;
  const [rows] = await readSheetValues(access, [range], "FORMULA");
  const hasHeader = rows[0]?.[4] === creditHeader;
  const occupied = !hasHeader && rows.some(row => row[4] != null && row[4] !== "");
  const overrides = readReimbursementOverrides(occupied ? rows.map(row => row.slice(0, 4)) : rows);
  for (const { revision } of overrides.values()) {
    if (!isUuid(revision)) throw new WorkbookWriteError("The reimbursement tracking tab has an invalid revision.", 422);
  }
  return { tab, overrides, hasHeader, occupied, nextRow: rows.length + 1 };
}

export async function getTransactionReimbursement(
  accessToken: string,
  transactionId: string,
  canWrite: boolean,
  knownTabs: readonly WorkbookTab[],
  charge: TransactionSummary,
  byId: ReturnType<typeof indexTransactionsById>,
  deletions?: TransactionDeletions,
): Promise<{ reimbursement?: TransactionReimbursement; related?: TransactionSummary } | undefined> {
  const id = process.env.GOOGLE_SHEETS_SPREADSHEET_ID?.trim();
  if (!id || !isCategoryTransactionId(transactionId)) return;
  const access = { id, token: accessToken };
  try {
    if (charge.type === "Credit" && deletions) {
      const { overrides } = await readReimbursementTracker(access, knownTabs);
      for (const [original, entry] of overrides) {
        if (entry.creditId !== transactionId || isTransactionDeleted(deletions, original)) continue;
        const related = byId.get(original)?.summary;
        if (related && isCharge(related) && entry.receivedMinor === -charge.amountMinor) return { related };
      }
      return;
    }
    if (!isCharge(charge)) return;
    const [{ tab, overrides, nextRow }, [balanceRows]] = await Promise.all([
      readReimbursementTracker(access, knownTabs), readSheetValues(access, [reimbursementBalancesRange]),
    ]);
    const override = overrides.get(transactionId);
    const workbook = readReimbursementCharges(balanceRows).get(transactionId)?.balances ?? [];
    const writable = canWrite && !!tab && (override?.row ?? nextRow) <= reimbursementTabDefinition.rowCount;
    const reimbursement = transactionReimbursement(transactionId, charge.amountMinor, workbook, override, writable);
    const credits = deletions ? availableCredits(byId, deletions, overrides, transactionId, charge.amountMinor,
      writable ? await readReceipts(access).catch(() => []) : []) : [];
    const credit = credits.find(item => item.id === override?.creditId && -item.amountMinor === override.receivedMinor);
    if (writable) reimbursement.credits = credits;
    return { reimbursement, related: credit ? byId.get(credit.id)?.summary : undefined };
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
  const { transactionId, expectedMinor, receivedMinor } = payload;
  const [{ tab, overrides, nextRow, hasHeader, occupied }, [transactionRows, balanceRows], deletions] = await Promise.all([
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

  const transactions = parseTransactions(transactionRows);
  const charge = verifiedReimbursementCharges(transactions).get(transactionId);
  if (!charge) throw new WorkbookWriteError("This charge could not be verified uniquely.", 409);
  const existing = overrides.get(transactionId);
  let workbook;
  try {
    workbook = readReimbursementCharges(balanceRows).get(transactionId)?.balances ?? [];
  } catch {
    throw new WorkbookWriteError("The workbook reimbursement balances could not be verified.", 422);
  }
  const change = planReimbursementChange(charge.amountMinor, workbook, existing, payload);
  if (change.error !== undefined) throw new WorkbookWriteError(change.error, change.status);
  const row = existing?.row ?? nextRow;
  if (row > reimbursementTabDefinition.rowCount) throw new WorkbookWriteError("The reimbursement tracking tab is full.", 422);

  const { creditId } = payload;
  if (creditId && !availableCredits(indexTransactionsById(transactions), deletions, overrides, transactionId, charge.amountMinor,
    isCategoryTransactionId(creditId) ? [] : await readReceipts(access))
    .some(credit => credit.id === creditId && -credit.amountMinor === receivedMinor)) {
    throw new WorkbookWriteError("This credit changed or is already linked. Reload before saving.", 409);
  }
  const requests = [];
  if (creditId && occupied) throw new WorkbookWriteError("Column E is already in use on Transaction Reimbursements.", 422);
  if (creditId && !hasHeader) {
    if (tab.gridProperties.columnCount === 4) {
      requests.push({ appendDimension: { sheetId: tab.sheetId, dimension: "COLUMNS", length: 1 } });
    }
    requests.push(updateRow(tab.sheetId, 1, 5, [creditHeader]));
  }
  requests.push(updateRow(tab.sheetId, row, 1, [transactionId, payload.deleted ? "Deleted" : expectedMinor ?? "", receivedMinor, requestId,
    ...(hasHeader || creditId ? [creditId ?? ""] : [])]));
  return {
    requests,
    audit: [transactionId, JSON.stringify(existing?.creditId ? { ...change.before, creditId: existing.creditId } : change.before),
      JSON.stringify(payload.deleted ? { deleted: true } : creditId ? { ...change.after, creditId } : change.after)] as [string, string, string],
  };
}
