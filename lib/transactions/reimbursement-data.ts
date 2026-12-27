import { isCategoryTransactionId } from "./category-overrides";

export const reimbursementTabDefinition = {
  title: "Transaction Reimbursements",
  headers: ["Transaction ID", "Expected Back (cents)", "Received (cents)", "Revision"],
  rowCount: 5001,
};

export const reimbursementOverridesRange = `'${reimbursementTabDefinition.title}'!A1:D${reimbursementTabDefinition.rowCount}`;
export const reimbursementBalancesRange = "'Reimbursements'!A6:K1000";

export function isCreditId(value: unknown): value is string {
  return isCategoryTransactionId(value) || (typeof value === "string" && /^(bank|venmo)-[A-Za-z0-9_-]{43}$/.test(value));
}

export const allocationHeader = "Allocated (cents)";
export const creditHeader = "Reimbursement Credit ID";

export type ReimbursementEditPayload = {
  deleted?: boolean;
  creditId?: string | null;
  allocation?: { cents: number; available: number; total: number };
  transactionId: string;
  expectedRevision: string;
  expectedBalance: ReimbursementBalanceSnapshot;
  expectedLinkedBalance: ReimbursementBalanceSnapshot | null;
  expectedMinor: number | null;
  receivedMinor: number;
};

type ReimbursementInputs = {
  expectedMinor: number | null;
  receivedMinor: number | null;
};

export type ReimbursementBalanceSnapshot = ReimbursementInputs & {
  originalMinor: number;
};

export type ReimbursementFigures = ReimbursementInputs & {
  originalMinor: number | null;
  owedMinor: number | null;
  netMinor: number | null;
  status: string;
};

export type CreditChoice = { availableMinor?: number; id: string; key: string; merchant: string; date: string; card: string; amountMinor: number };

export type TransactionReimbursement = ReimbursementBalanceSnapshot & {
  creditId?: string;
  allocatedMinor?: number;
  credits?: CreditChoice[];
  transactionId: string;
  revision: string;
  owedMinor: number | null;
  netMinor: number | null;
  linkedBalance: ReimbursementFigures | null;
  source: "manual" | "workbook" | "none";
  canEdit: boolean;
  canClear: boolean;
  issue?: "manual" | "workbook";
};

export type ReimbursementOverride = {
  deleted?: boolean;
  creditId?: string;
  allocatedMinor?: number;
  row: number;
  revision: string;
  expectedMinor: number | null;
  receivedMinor: number;
};

export function isReimbursementAmount(value: unknown): value is number {
  // Sheets preserves at most 15 significant digits in a numeric cell.
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0 && value <= 999_999_999_999_999;
}

export function isReimbursementBalanceSnapshot(value: unknown): value is ReimbursementBalanceSnapshot {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const fields = value as Record<string, unknown>;
  if (Object.keys(fields).length !== 3) return false;
  const { originalMinor, expectedMinor, receivedMinor } = fields;
  return isReimbursementAmount(originalMinor) && originalMinor > 0 &&
    (expectedMinor === null || isReimbursementAmount(expectedMinor)) &&
    (receivedMinor === null || isReimbursementAmount(receivedMinor));
}

export function reimbursementSnapshot(figures: ReimbursementInputs | null, originalMinor: number): ReimbursementBalanceSnapshot {
  return {
    originalMinor,
    expectedMinor: figures?.expectedMinor ?? null,
    receivedMinor: figures?.receivedMinor ?? null,
  };
}

export function sameReimbursementSnapshot(
  first: ReimbursementBalanceSnapshot | null,
  second: ReimbursementBalanceSnapshot | null,
) {
  return first?.originalMinor === second?.originalMinor &&
    first?.expectedMinor === second?.expectedMinor && first?.receivedMinor === second?.receivedMinor;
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

  const linked = new Map<string, boolean>();
  const overrides = new Map<string, ReimbursementOverride>();
  for (const [index, row] of rows.slice(1).entries()) {
    if (row.every((value) => value == null || value === "")) continue;
    const [id, rawExpected, receivedMinor, revision] = row;
    const deleted = rawExpected === "Deleted";
    const expectedMinor = deleted || rawExpected == null || rawExpected === "" ? null : rawExpected;
    if (!isCategoryTransactionId(id) || overrides.has(id) || typeof revision !== "string" || !revision ||
        (expectedMinor !== null && !isReimbursementAmount(expectedMinor)) ||
        !isReimbursementAmount(receivedMinor) || !validReimbursementAmounts(expectedMinor, receivedMinor)) {
      throw new Error("Invalid or duplicate reimbursement override.");
    }
    const creditId = row[4] || undefined;
    const allocation = row[5];
    const shared = allocation != null && allocation !== "";
    if (shared && (rows[0][5] !== allocationHeader || !creditId || !isReimbursementAmount(allocation) ||
        allocation < 1 || allocation > receivedMinor)) throw new Error("Invalid receipt allocation.");
    if (creditId !== undefined) {
      if (rows[0][4] !== creditHeader || !isCreditId(creditId) || creditId === id ||
          (linked.has(creditId) && (!shared || !linked.get(creditId))) || expectedMinor === null || !receivedMinor) throw new Error("Invalid reimbursement credit.");
      linked.set(creditId, shared);
    }
    overrides.set(id, { ...(deleted ? { deleted } : {}), ...(creditId ? { creditId, ...(shared ? { allocatedMinor: Number(allocation) } : {}) } : {}), row: index + 2, revision, expectedMinor, receivedMinor });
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

// All three consumers resolve the same effective amounts. A null workbook entry represents a malformed row.
export function resolveReimbursement({
  originalMinor, workbook, override, writable = false,
}: {
  originalMinor?: number;
  workbook: readonly (ReimbursementFigures | null)[];
  override?: ReimbursementOverride;
  writable?: boolean;
}) {
  const linkedBalance = workbook.length === 1 ? workbook[0] : null;
  const expectedMinor = override?.expectedMinor ?? null;
  const receivedMinor = override?.receivedMinor ?? 0;
  const hasManual = expectedMinor !== null;
  const workbookConflict = workbook.length > 0 &&
    (!linkedBalance || (originalMinor !== undefined && linkedBalance.originalMinor !== originalMinor));
  const manualConflict = hasManual && (originalMinor === undefined ||
    expectedMinor > originalMinor || receivedMinor > originalMinor);
  const canWrite = writable && originalMinor !== undefined && !workbookConflict;
  const workbookOutsideManualBounds = originalMinor !== undefined &&
    ((linkedBalance?.expectedMinor ?? 0) > originalMinor || (linkedBalance?.receivedMinor ?? 0) > originalMinor);
  const canEdit = canWrite && !manualConflict && (hasManual || !workbookOutsideManualBounds);
  const canClear = canWrite && (hasManual || Boolean(override?.deleted));
  if (workbookConflict) {
    return { source: "none", balance: null, linkedBalance: null, issue: "workbook", canEdit, canClear } as const;
  }
  if (override?.deleted) {
    return { source: "none", balance: null, linkedBalance, issue: undefined, canEdit, canClear } as const;
  }
  if (hasManual && !manualConflict && originalMinor !== undefined) {
    const { owed, net, status } = reimbursementBalance(originalMinor, expectedMinor, receivedMinor);
    const balance = { originalMinor, expectedMinor, receivedMinor, owedMinor: owed, netMinor: net, status };
    return { source: "manual", balance, linkedBalance, issue: undefined, canEdit, canClear } as const;
  }
  return {
    source: linkedBalance ? "workbook" : "none",
    balance: linkedBalance,
    linkedBalance,
    issue: manualConflict ? "manual" : undefined,
    canEdit,
    canClear,
  } as const;
}

export function transactionReimbursement(
  transactionId: string,
  originalMinor: number,
  workbook: readonly (ReimbursementFigures | null)[],
  override: ReimbursementOverride | undefined,
  writable: boolean,
): TransactionReimbursement {
  const { balance, ...resolved } = resolveReimbursement({ originalMinor, workbook, override, writable });
  return {
    ...resolved,
    transactionId,
    creditId: override?.creditId,
    allocatedMinor: override?.creditId ? override.allocatedMinor ?? override.receivedMinor : undefined,
    revision: override?.revision ?? "",
    ...reimbursementSnapshot(balance, originalMinor),
    owedMinor: balance?.owedMinor ?? null,
    netMinor: balance?.netMinor ?? null,
  };
}

export function planReimbursementChange(
  originalMinor: number,
  workbook: readonly (ReimbursementFigures | null)[],
  current: ReimbursementOverride | undefined,
  payload: ReimbursementEditPayload,
) {
  const resolved = resolveReimbursement({ originalMinor, workbook, override: current, writable: true });
  if (resolved.issue === "workbook") {
    return { error: "This charge’s workbook reimbursement balance could not be verified.", status: 409 } as const;
  }
  const before = reimbursementSnapshot(resolved.balance, originalMinor);
  const linked = resolved.linkedBalance ? reimbursementSnapshot(resolved.linkedBalance, originalMinor) : null;
  if ((current?.creditId && payload.creditId === undefined) || (current?.revision ?? "") !== payload.expectedRevision ||
      !sameReimbursementSnapshot(before, payload.expectedBalance) ||
      !sameReimbursementSnapshot(linked, payload.expectedLinkedBalance)) {
    return { error: "The reimbursement changed. Reload it before saving.", status: 409 } as const;
  }

  const { expectedMinor, receivedMinor } = payload;
  if (payload.deleted ? !resolved.balance : expectedMinor === null ? !resolved.canClear : !resolved.canEdit) {
    return { error: "This reimbursement override cannot be changed. Reload it before saving.", status: 409 } as const;
  }
  if (!validReimbursementAmounts(expectedMinor, receivedMinor) ||
      (expectedMinor ?? 0) > originalMinor || receivedMinor > originalMinor) {
    return { error: "Reimbursement amounts must be within the original charge.", status: 422 } as const;
  }
  const after = payload.deleted ? null : expectedMinor === null ? linked : reimbursementSnapshot({ expectedMinor, receivedMinor }, originalMinor);
  return { before: resolved.balance ? before : null, after };
}
