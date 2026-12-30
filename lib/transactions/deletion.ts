import { isBankId } from "./expense-id";
import { isUuid } from "../workbook/schema";
import { hasCategoryEmail, isCategoryTransactionId, transactionIdFromEmail } from "./category-overrides";
import { filterTransactionRows, expenseIndex, parseTransactions, TRANSACTION_HEADER, type ParsedTransaction } from "./data";
import { GROSS_REPORT_HEADER, matchesGrossTransaction, matchesNetTransaction, NET_REPORT_HEADER } from "./report-identity";
import type { TransactionFilters, TransactionSummary } from "./types";

type Rows = readonly (readonly unknown[])[];

export const transactionDeletionTabDefinition = {
  title: "Transaction Deletions",
  headers: ["Transaction ID", "Deleted", "Revision"],
  rowCount: 5001,
} as const;

export const grossReportWithEmailRange = "'Budget Data'!A5:I4000";
export const netTransactionReportRange = "'Budget Data'!S5:AE4000";

type DeletionState = { row: number; deleted: boolean; revision: string };

export type TransactionDeletions = {
  prepared: boolean;
  rows: ReadonlyMap<string, DeletionState>;
};

export type TransactionDeletion = {
  transactionId: string;
  deleted: boolean;
  revision: string;
  canEdit: boolean;
  canRestore: boolean;
};

export type TransactionDeletionSnapshot = Pick<TransactionSummary, "date" | "merchant" | "amountMinor">;

export type DeletedTransaction = {
  transactionId: string;
  revision: string;
  canRestore: boolean;
  summary?: TransactionSummary;
};

export function parseTransactionDeletions(rows: Rows): TransactionDeletions | null {
  const { headers, rowCount } = transactionDeletionTabDefinition;
  if (rows.length > rowCount || !headers.every((header, index) => rows[0]?.[index] === header)) return null;

  const entries = new Map<string, DeletionState>();
  for (let index = 1; index < rows.length; index++) {
    const [id, deleted, revision] = rows[index];
    if (rows[index].every((cell) => cell == null || cell === "")) continue;
    if (!(isCategoryTransactionId(id) || isBankId(id)) || entries.has(id) || typeof deleted !== "boolean" || !isUuid(revision)) return null;
    entries.set(id, { row: index + 1, deleted, revision });
  }

  return { prepared: true, rows: entries };
}

export function hasDeletedTransactions(deletions: TransactionDeletions): boolean {
  return [...deletions.rows.values()].some(({ deleted }) => deleted);
}

export function isTransactionDeleted(deletions: TransactionDeletions, transactionId: unknown): boolean {
  return typeof transactionId === "string" && deletions.rows.get(transactionId)?.deleted === true;
}

export function filterDeletedTransactions(deletions: TransactionDeletions, transactions: readonly ParsedTransaction[],
  filters: TransactionFilters, canRestore: boolean, pageSize?: number) {
  const byId = expenseIndex(transactions);
  const records = [...deletions.rows].flatMap(([transactionId, { deleted, revision }]) => {
    if (!deleted) return [];
    const transaction = byId.get(transactionId);
    return [{ transactionId, revision, canRestore, summary: transaction?.summary, memo: transaction?.memo }];
  });
  for (const { summary, memo, manual } of transactions) {
    if (manual?.deleted) records.push({ summary, memo, transactionId: "manual-" + manual.id,
      revision: manual.revision, canRestore: false });
  }
  const { rows, ...pagination } = filterTransactionRows(records, filters, pageSize);
  return {
    ...pagination,
    items: rows.flatMap(({ summary }) => summary ? [summary] : []),
    deletedItems: rows.map(({ transactionId, revision, canRestore, summary }): DeletedTransaction =>
      ({ transactionId, revision, canRestore, summary })),
  };
}

const grossEmailHeaders = new Set(["Gmail source", "Gmail URL", "Email"]);

function hasGrossEmailColumn(header: readonly unknown[] | undefined): boolean {
  return Boolean(header && GROSS_REPORT_HEADER.every((name, index) => header[index] === name) &&
    typeof header[8] === "string" && grossEmailHeaders.has(header[8]));
}

export function grossReportEmailId(row: readonly unknown[], header: readonly unknown[] | undefined): string | undefined {
  return hasGrossEmailColumn(header) ? transactionIdFromEmail(row[8]) : undefined;
}

function hasReportIdentityColumns(gross: Rows, net: Rows, canonical: Rows): boolean {
  return hasGrossEmailColumn(gross[0]) && NET_REPORT_HEADER.every((name, index) => net[0]?.[index] === name) &&
    TRANSACTION_HEADER.every((name, index) => canonical[0]?.[index] === name);
}

export function findDeletionSource(gross: Rows, net: Rows, canonical: Rows, transactionId: string) {
  if (!hasReportIdentityColumns(gross, net, canonical)) return undefined;

  const sourceMatches = canonical.slice(1).filter((row) =>
    row[11] === transactionId || hasCategoryEmail(transactionId, row[13]));
  const source = sourceMatches[0];
  if (sourceMatches.length !== 1 || source[11] !== transactionId || !hasCategoryEmail(transactionId, source[13])) {
    return undefined;
  }

  const grossMatches = gross.slice(1).filter((row) => hasCategoryEmail(transactionId, row[8]));
  if (grossMatches.length !== 1 || !matchesGrossTransaction(grossMatches[0], source)) return undefined;

  const netMatches = net.slice(1).filter((row) => row[9] === transactionId || hasCategoryEmail(transactionId, row[11]));
  return netMatches.length && netMatches.every((row) => matchesNetTransaction(row, source)) ? source : undefined;
}

export function matchesDeletionSnapshot(source: readonly unknown[], expected: TransactionDeletionSnapshot): boolean {
  try {
    const [{ summary }] = parseTransactions([TRANSACTION_HEADER, source]);
    return summary.date === expected.date && summary.merchant === expected.merchant && summary.amountMinor === expected.amountMinor;
  } catch {
    return false;
  }
}

export function canDeleteFromReports(gross: Rows, net: Rows, canonical: Rows, transactionId: string): boolean {
  return Boolean(findDeletionSource(gross, net, canonical, transactionId));
}

export function filterDeletedReportRows(
  gross: Rows,
  net: Rows,
  canonical: Rows,
  deletions: TransactionDeletions,
): [Rows, Rows] | null {
  if (!hasDeletedTransactions(deletions)) return [gross, net];
  if (!hasReportIdentityColumns(gross, net, canonical)) return null;

  const expectedGross = new Map<string, readonly unknown[]>();
  for (const row of canonical.slice(1)) {
    const id = row[11];
    const emailId = transactionIdFromEmail(row[13]);
    if (emailId !== id && isTransactionDeleted(deletions, emailId)) return null;
    if (!isTransactionDeleted(deletions, id)) continue;
    if (!hasCategoryEmail(id, row[13]) || expectedGross.has(id)) return null;
    expectedGross.set(id, row);
  }

  const visibleGross = [gross[0]];
  const seen = new Set<string>();
  for (const row of gross.slice(1)) {
    const id = transactionIdFromEmail(row[8]);
    if (!id || !isTransactionDeleted(deletions, id)) {
      visibleGross.push(row);
      continue;
    }

    const expected = expectedGross.get(id);
    if (seen.has(id) || !expected || !matchesGrossTransaction(row, expected)) return null;
    seen.add(id);
    visibleGross.push([]);
  }
  if (seen.size !== expectedGross.size) return null;

  const visibleNet = [net[0]];
  const seenInNet = new Set<string>();
  for (const row of net.slice(1)) {
    const id = row[9];
    if (!isTransactionDeleted(deletions, id)) {
      if (isTransactionDeleted(deletions, transactionIdFromEmail(row[11]))) return null;
      visibleNet.push(row);
      continue;
    }
    if (typeof id !== "string") return null;
    const expected = expectedGross.get(id);
    if (!expected || !matchesNetTransaction(row, expected)) return null;
    seenInNet.add(id);
    visibleNet.push([]);
  }

  return seenInNet.size === expectedGross.size ? [visibleGross, visibleNet] : null;
}
