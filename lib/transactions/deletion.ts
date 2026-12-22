import { isUuid } from "../workbook/schema";
import { hasCategoryEmail, isCategoryTransactionId, transactionIdFromEmail } from "./category-overrides";
import { TRANSACTION_HEADER } from "./data";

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

export function parseTransactionDeletions(rows: Rows): TransactionDeletions | null {
  const { headers, rowCount } = transactionDeletionTabDefinition;
  if (rows.length > rowCount || !headers.every((header, index) => rows[0]?.[index] === header)) return null;

  const entries = new Map<string, DeletionState>();
  for (let index = 1; index < rows.length; index++) {
    const [id, deleted, revision] = rows[index];
    if (rows[index].every((cell) => cell == null || cell === "")) continue;
    if (!isCategoryTransactionId(id) || entries.has(id) || typeof deleted !== "boolean" || !isUuid(revision)) return null;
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

const grossIdentityHeader = ["Date", "Time", "Card", "Ending", "Merchant", "Type", "Amount"];
const grossEmailHeaders = new Set(["Gmail source", "Gmail URL", "Email"]);

function hasGrossEmailColumn(header: readonly unknown[] | undefined): boolean {
  return Boolean(header && grossIdentityHeader.every((name, index) => header[index] === name) &&
    typeof header[8] === "string" && grossEmailHeaders.has(header[8]));
}

export function grossReportEmailId(row: readonly unknown[], header: readonly unknown[] | undefined): string | undefined {
  return hasGrossEmailColumn(header) ? transactionIdFromEmail(row[8]) : undefined;
}

function matchesGrossSource(gross: readonly unknown[], canonical: readonly unknown[]): boolean {
  return grossIdentityHeader.every((_, index) => (gross[index] ?? "") === (canonical[index] ?? ""));
}

function hasNetIdentityColumns(header: readonly unknown[] | undefined): boolean {
  return header?.[9] === "Transaction ID" && header[11] === "Gmail URL";
}

function netMatchesVerifiedId(row: readonly unknown[], transactionId: string): boolean {
  if (row[9] === transactionId) return row[11] == null || row[11] === "" || hasCategoryEmail(transactionId, row[11]);
  return !hasCategoryEmail(transactionId, row[11]);
}

export function canDeleteFromReports(gross: Rows, net: Rows, canonical: Rows, transactionId: string): boolean {
  if (!hasGrossEmailColumn(gross[0]) || !hasNetIdentityColumns(net[0]) ||
    !TRANSACTION_HEADER.every((header, index) => canonical[0]?.[index] === header)) return false;

  const sourceMatches = canonical.slice(1).filter((row) => row[11] === transactionId);
  if (sourceMatches.length !== 1 || !hasCategoryEmail(transactionId, sourceMatches[0][13])) return false;

  const grossMatches = gross.slice(1).filter((row) => transactionIdFromEmail(row[8]) === transactionId);
  const netRows = net.slice(1);
  return grossMatches.length === 1 &&
    matchesGrossSource(grossMatches[0], sourceMatches[0]) &&
    netRows.some((row) => row[9] === transactionId) && netRows.every((row) => netMatchesVerifiedId(row, transactionId));
}

export function filterDeletedReportRows(
  gross: Rows,
  net: Rows,
  canonical: Rows,
  deletions: TransactionDeletions,
): [Rows, Rows] | null {
  if (!hasDeletedTransactions(deletions)) return [gross, net];
  if (!hasGrossEmailColumn(gross[0]) || !hasNetIdentityColumns(net[0]) ||
    !TRANSACTION_HEADER.every((header, index) => canonical[0]?.[index] === header)) return null;

  const expectedGross = new Map<string, readonly unknown[]>();
  for (const row of canonical.slice(1)) {
    const id = row[11];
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
    if (seen.has(id) || !expected || !matchesGrossSource(row, expected)) return null;
    seen.add(id);
    visibleGross.push([]);
  }
  if (seen.size !== expectedGross.size) return null;

  const visibleNet = [net[0]];
  const seenInNet = new Set<string>();
  for (const row of net.slice(1)) {
    if (!isTransactionDeleted(deletions, row[9])) {
      if (isTransactionDeleted(deletions, transactionIdFromEmail(row[11]))) return null;
      visibleNet.push(row);
      continue;
    }
    if (typeof row[9] !== "string" || !expectedGross.has(row[9]) || !netMatchesVerifiedId(row, row[9])) return null;
    seenInNet.add(row[9]);
    visibleNet.push([]);
  }

  return seenInNet.size === expectedGross.size ? [visibleGross, visibleNet] : null;
}
