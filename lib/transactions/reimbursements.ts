import "server-only";

import { extraExpenses } from "./expense-edits";
import { isExpenseId, isExtraId } from "./expense-id";
import { eventId } from "./checking";
import { allocationRequests } from "./receipt-allocations";
import { chartToday } from "../charts/ranges";
import { CASH_RANGES } from "../planning/cash-flow";
import { venmoHeaders, venmoRange } from "../review/venmo";
import { availableCredits, receiptChoices, receiptMatches, reservedRefunds } from "./reimbursement-credits";

import { readReimbursementCharges } from "../planning/data";
import type { WorkbookWriteAccess } from "../workbook/sheets";
import { isUuid } from "../workbook/schema";
import {
  readSheetValues, updateRow, WorkbookWriteError, type WorkbookReadAccess, type WorkbookTab,
} from "../workbook/sheets";
import { isCategoryTransactionId, transactionIdFromEmail } from "./category-overrides";
import { expenseIndex, indexTransactionsById, parseTransactions, TRANSACTION_RANGE, type ParsedTransaction } from "./data";
import { isTransactionDeleted, type TransactionDeletions } from "./deletion";
import { readTransactionDeletions } from "./deletion-workbook";
import {
  allocationTab, allocationMarker, sharesFor, allocationHeader, creditHeader, isReimbursementAmount, planReimbursementChange, readReimbursementOverrides, reimbursementBalancesRange,
  reimbursementOverridesRange, reimbursementTabDefinition, transactionReimbursement,
  type ReimbursementEditPayload, type ReimbursementOverride, type TransactionReimbursement,
} from "./reimbursement-data";
import type { TransactionSummary } from "./types";

async function readRefundReservations(access: WorkbookReadAccess, tabs: readonly WorkbookTab[]) {
  if (!tabs.some(t => t.title === "Refund Links")) return new Set<string>();
  const [rows] = await readSheetValues(access, ["'Refund Links'!A1:H1001"]);
  return reservedRefunds(rows);
}

async function readReceipts(access: WorkbookReadAccess) {
  const [bank, venmo] = await readSheetValues(access, [CASH_RANGES[1], venmoRange]);
  return receiptChoices(bank, venmo, chartToday());
}

function isCharge(transaction: TransactionSummary) {
  return ["Charge", "Manual", "Withdrawal"].includes(transaction.type) && !/hold|pending auth|failed|reversed|declined|cancel+ed/i.test(transaction.status ?? "") && isReimbursementAmount(transaction.amountMinor) && transaction.amountMinor > 0;
}

export function verifiedReimbursementCharges(transactions: readonly ParsedTransaction[]) {
  const charges = new Map<string, TransactionSummary>();
  for (const [id, transaction] of expenseIndex(transactions)) {
    if (isExpenseId(id) && transaction && isCharge(transaction.summary)) charges.set(id, transaction.summary);
  }
  return charges;
}

export async function readReimbursementTracker(access: WorkbookReadAccess, tabs: readonly WorkbookTab[]) {
  const tab = tabs.find(({ title }) => title === reimbursementTabDefinition.title);
  const links = tabs.find(t => t.title === allocationTab.title);
  if (links && (!tab || links.gridProperties.columnCount < 4 || links.gridProperties.rowCount < allocationTab.rowCount)) {
    throw new WorkbookWriteError("The receipt allocation table has unexpected dimensions.", 422);
  }
  if (!tab) return { tab, overrides: new Map<string, ReimbursementOverride>(), nextRow: 2 };
  if (tab.gridProperties.rowCount < reimbursementTabDefinition.rowCount ||
      tab.gridProperties.columnCount < reimbursementTabDefinition.headers.length) {
    throw new WorkbookWriteError("The reimbursement tracking tab has unexpected dimensions.", 422);
  }
  const width = tab.gridProperties.columnCount;
  const range = reimbursementOverridesRange.replace(":D", width >= 6 ? ":F" : width >= 5 ? ":E" : ":D");
  const [rows, allocationRows] = await readSheetValues(access, [
    range, ...(links ? ["'Reimbursement Allocations'!A1:D5002"] : []),
  ], "FORMULA");
  const hasHeader = rows[0]?.[4] === creditHeader;
  const hasAllocation = rows[0]?.[5] === allocationHeader;
  const occupied = (!hasHeader && rows.some(row => row[4] != null && row[4] !== "")) ||
    (!hasAllocation && rows.some(row => row[5] != null && row[5] !== ""));
  const overrides = readReimbursementOverrides(rows.map(row => row.slice(0, hasAllocation ? 6 : hasHeader ? 5 : 4)), allocationRows);
  for (const { revision } of overrides.values()) {
    if (!isUuid(revision)) throw new WorkbookWriteError("The reimbursement tracking tab has an invalid revision.", 422);
  }
  return { tab, overrides, allocationRows, hasHeader, hasAllocation, occupied, nextRow: rows.length + 1 };
}

export async function getTransactionReimbursement(
  accessToken: string,
  transactionId: string,
  canWrite: boolean,
  knownTabs: readonly WorkbookTab[],
  charge: TransactionSummary,
  byId: ReturnType<typeof indexTransactionsById>,
  deletions?: TransactionDeletions,
): Promise<{ reimbursement?: TransactionReimbursement; related?: TransactionSummary[] } | undefined> {
  const id = process.env.GOOGLE_SHEETS_SPREADSHEET_ID?.trim();
  if (!id || !isExpenseId(transactionId)) return;
  const access = { id, token: accessToken };
  try {
    if (charge.type === "Credit" && deletions) {
      const { overrides } = await readReimbursementTracker(access, knownTabs);
      const related = [];
      for (const [original, entry] of overrides) {
        if (isTransactionDeleted(deletions, original)) continue;
        const share = sharesFor(entry).find(s => s.creditId === transactionId);
        const purchase = byId.get(original)?.summary;
        if (share && purchase && isCharge(purchase) && share.cents <= -charge.amountMinor) {
          related.push({ ...purchase, amountMinor: share.cents });
        }
      }
      return { related };
    }
    if (!isCharge(charge)) return;
    const [{ tab, overrides, nextRow }, [balanceRows], refunds] = await Promise.all([
      readReimbursementTracker(access, knownTabs), readSheetValues(access, [reimbursementBalancesRange]),
      readRefundReservations(access, knownTabs).catch(() => null),
    ]);
    const override = overrides.get(transactionId);
    const workbook = readReimbursementCharges(balanceRows).get(transactionId)?.balances ?? [];
    const writable = canWrite && !!tab && (override?.row ?? nextRow) <= reimbursementTabDefinition.rowCount;
    const reimbursement = transactionReimbursement(transactionId, charge.amountMinor, workbook, override, writable);
    const credits = deletions ? availableCredits(byId, deletions, overrides, transactionId, charge.amountMinor,
      writable ? await readReceipts(access).catch(() => []) : [], refunds) : [];
    const related = reimbursement.allocations.flatMap(share => {
      const credit = byId.get(share.creditId)?.summary;
      return credit && credits.some(item => item.id === share.creditId && share.cents <= -item.amountMinor)
        ? [{ ...credit, amountMinor: share.cents }] : [];
    });
    reimbursement.credits = credits;
    return { reimbursement, related };
  } catch {
    // Bad or unreadable reimbursement data does not make the transaction itself unreadable.
    return undefined;
  }
}

// Remove native receipt links in the same batch as a tracking deletion.
// Preserve the receipt, its source evidence and any independent receipts.
export function detachVenmo(rows: unknown[][], sheetId: number, charge: string,
  reserved: ReadonlySet<string>, received: number) {
  const conflict = new WorkbookWriteError("Verify linked Venmo receipts before deleting.", 409);
  if (!venmoHeaders.every((h,i) => rows[0]?.[i] === h)) throw conflict;
  let total = 0;
  return rows.slice(1).flatMap((row, i) => {
    if (row[9] !== charge) return [];
    const ref = row[12], email = transactionIdFromEmail(row[13]);
    if (row[8] !== "Reimbursement" || row[1] !== "Received" || !email ||
        typeof ref !== "string" || !/^[a-z0-9]{12,30}$/i.test(ref) ||
        rows.filter(r => r[12] === ref || transactionIdFromEmail(r[13]) === email).length !== 1 ||
        reserved.has(eventId("venmo", ref)) || typeof row[3] !== "number" || !(row[3] > 0)) throw conflict;
    total += Math.round(row[3] * 100);
    if (!Number.isSafeInteger(total) || total > received) throw conflict;
    return [updateRow(sheetId, i + 7, 9, ["Other receipt", ""])];
  });
}

export async function planReimbursementEdit(
  access: WorkbookWriteAccess,
  tabs: WorkbookTab[],
  { requestId, payload }: { requestId: string; payload: ReimbursementEditPayload },
) {
  const { transactionId, expectedMinor, receivedMinor } = payload;
  const [{ tab, overrides, nextRow, hasHeader, hasAllocation, occupied, allocationRows }, [transactionRows, balanceRows], deletions] = await Promise.all([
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
  if (isExtraId(transactionId)) transactions.push(...await extraExpenses(access, tabs));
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

  const before = sharesFor(existing);
  const claims = payload.allocations ?? (payload.creditId ? [{
    creditId: payload.creditId, cents: payload.allocation?.cents ?? receivedMinor,
    available: payload.allocation?.available ?? receivedMinor, total: payload.allocation?.total ?? receivedMinor,
  }] : []);
  const shares = claims.map(({ creditId, cents }) => ({ creditId, cents }));
  const allocated = shares.reduce((sum, s) => sum + s.cents, 0);
  if (allocated > receivedMinor || new Set(shares.map(s => s.creditId)).size !== shares.length) {
    throw new WorkbookWriteError("Check for duplicate receipts or an incorrect amount.", 422);
  }
  if (claims.length) {
    const external = claims.some(s => !isCategoryTransactionId(s.creditId));
    const needsRefundCheck = claims.some(s => !s.creditId.startsWith("venmo-"));
    const [receipts, refunds] = await Promise.all([
      external ? readReceipts(access) : [],
      needsRefundCheck ? readRefundReservations(access, tabs) : null,
    ]);
    if (needsRefundCheck && !refunds) throw new WorkbookWriteError("Check refund links before allocating this receipt.", 409);
    const choices = availableCredits(expenseIndex(transactions), deletions, overrides, transactionId,
      charge.amountMinor, receipts, refunds);
    if (!claims.every(claim => receiptMatches(choices, claim.creditId, receivedMinor, claim))) {
      throw new WorkbookWriteError("Receipt or available amount changed. Reload before saving.", 409);
    }
  }
  if (occupied && (claims.length || before.length)) {
    throw new WorkbookWriteError("Check reimbursement columns E and F.", 422);
  }
  const requests = allocationRequests(tabs, allocationRows, transactionId, requestId, shares);
  const venmo = tabs.find(t => t.title === "Venmo Activity");
  if (payload.deleted && venmo && isCategoryTransactionId(transactionId)) {
    const [literal] = await readSheetValues(access, [venmoRange], "FORMULA");
    const reserved = new Set([...overrides.values()].flatMap(o => sharesFor(o).map(s => s.creditId)));
    requests.push(...detachVenmo(literal, venmo.sheetId, transactionId, reserved,
      payload.expectedLinkedBalance?.receivedMinor ?? 0));
  }
  if (claims.length && tab.gridProperties.columnCount < 6) {
    requests.push({ appendDimension: { sheetId: tab.sheetId, dimension: "COLUMNS", length: 6 - tab.gridProperties.columnCount } });
  }
  if (claims.length && !hasHeader) requests.push(updateRow(tab.sheetId, 1, 5, [creditHeader]));
  if (claims.length && !hasAllocation) requests.push(updateRow(tab.sheetId, 1, 6, [allocationHeader]));
  requests.push(updateRow(tab.sheetId, row, 1, [
    transactionId, payload.deleted ? "Deleted" : expectedMinor ?? "", receivedMinor, requestId,
    ...(claims.length ? [allocationMarker, allocated] : before.length ? (hasAllocation ? ["", ""] : [""]) : []),
  ]));
  return {
    requests,
    audit: [transactionId,
      JSON.stringify(before.length ? { ...change.before, allocations: before } : change.before),
      JSON.stringify(payload.deleted ? { deleted: true } : shares.length ? { ...change.after, allocations: shares } : change.after),
    ] as [string, string, string],
  };
}
