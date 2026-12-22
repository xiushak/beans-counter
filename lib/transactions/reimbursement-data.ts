import { isCategoryTransactionId } from "./category-overrides";

export const reimbursementTabDefinition = {
  title: "Transaction Reimbursements",
  headers: ["Transaction ID", "Expected Back (cents)", "Received (cents)", "Revision"],
  rowCount: 5001,
};

export const reimbursementOverridesRange = `'${reimbursementTabDefinition.title}'!A1:D${reimbursementTabDefinition.rowCount}`;
export const reimbursementBalancesRange = "'Reimbursements'!A6:K1000";

export type ReimbursementEditPayload = {
  transactionId: string;
  expectedRevision: string;
  expectedMinor: number | null;
  receivedMinor: number;
};

export type TransactionReimbursement = {
  transactionId: string;
  revision: string;
  expectedMinor: number | null;
  receivedMinor: number | null;
  canEdit: boolean;
};

export type ReimbursementOverride = {
  row: number;
  revision: string;
  expectedMinor: number | null;
  receivedMinor: number;
};

export function isReimbursementAmount(value: unknown): value is number {
  // Sheets preserves at most 15 significant digits in a numeric cell.
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0 && value <= 999_999_999_999_999;
}

export function validReimbursementAmounts(expected: unknown, received: unknown): boolean {
  return expected === null
    ? received === 0
    : isReimbursementAmount(expected) && expected > 0 && isReimbursementAmount(received);
}

export function readReimbursementOverrides(rows: readonly (readonly unknown[])[]) {
  if (rows.length > reimbursementTabDefinition.rowCount ||
      !reimbursementTabDefinition.headers.every((header, index) => rows[0]?.[index] === header)) {
    throw new Error("Unexpected reimbursement override headers.");
  }

  const overrides = new Map<string, ReimbursementOverride>();
  for (const [index, row] of rows.slice(1).entries()) {
    if (row.every((value) => value == null || value === "")) continue;
    const [id, rawExpected, receivedMinor, revision] = row;
    const expectedMinor = rawExpected == null || rawExpected === "" ? null : rawExpected;
    if (!isCategoryTransactionId(id) || overrides.has(id) || typeof revision !== "string" || !revision ||
        (expectedMinor !== null && !isReimbursementAmount(expectedMinor)) ||
        !isReimbursementAmount(receivedMinor) || !validReimbursementAmounts(expectedMinor, receivedMinor)) {
      throw new Error("Invalid or duplicate reimbursement override.");
    }
    overrides.set(id, { row: index + 2, revision, expectedMinor, receivedMinor });
  }
  return overrides;
}

export function reimbursementBalance(original: number, expected: number, received: number) {
  return {
    expected,
    received,
    owed: Math.max(0, expected - received),
    net: original - received,
    status: received === 0 ? "Expected" : received < expected ? "Partial" : "Received",
  };
}
