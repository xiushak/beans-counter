import { isExpenseId } from "./expense-id";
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

export const allocationTab = {
  title: "Reimbursement Allocations",
  headers: ["Transaction ID", creditHeader, allocationHeader, "Revision"],
  rowCount: 5001,
};
export const allocationMarker = "Reimbursement Allocations";
export type ReceiptShare = { creditId: string; cents: number };
export type ReceiptClaim = ReceiptShare & { available: number; total: number };

export type ReimbursementEditPayload = {
  allocations?: ReceiptClaim[];
  previous?: ReceiptShare[];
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
  allocations: ReceiptShare[];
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
  allocations?: ReceiptShare[];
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

export function sharesFor(entry?: ReimbursementOverride): ReceiptShare[] {
  if (!entry) return [];
  if (entry.allocations) return entry.allocations;
  return entry.creditId ? [{ creditId: entry.creditId, cents: entry.allocatedMinor ?? entry.receivedMinor }] : [];
}

export function sameShares(a: ReceiptShare[], b: ReceiptShare[]) {
  const amounts = new Map(a.map(s => [s.creditId, s.cents]));
  return a.length === b.length && b.every(s => amounts.get(s.creditId) === s.cents);
}

type Rows = readonly (readonly unknown[])[];
export function readReimbursementOverrides(rows: Rows, allocations?: Rows) {
  if (rows.length > reimbursementTabDefinition.rowCount ||
      !reimbursementTabDefinition.headers.every((header, index) => rows[0]?.[index] === header)) {
    throw new Error("Unexpected reimbursement override headers.");
  }

  if (allocations && (allocations.length > allocationTab.rowCount ||
      !allocationTab.headers.every((name, i) => allocations[0]?.[i] === name))) {
    throw Error("Unexpected allocation table.");
  }
  const multi = new Map<string, { revision: string; amounts: Map<string, number> }>();
  for (const row of allocations?.slice(1) ?? []) {
    if (row.every(v => v === "" || v == null)) continue;
    const [id, creditId, cents, revision] = row;
    if (!isExpenseId(id) || !isCreditId(creditId) || id === creditId ||
        !isReimbursementAmount(cents) || !cents || typeof revision !== "string" || !revision) {
      throw Error("Invalid receipt allocation.");
    }
    const group = multi.get(id) ?? { revision, amounts: new Map<string, number>() };
    if (group.revision !== revision || group.amounts.has(creditId)) throw Error("Conflicting receipt allocation.");
    group.amounts.set(creditId, cents);
    multi.set(id, group);
  }
  const linked = new Map<string, boolean>();
  function reserve(key: string, partial: boolean) {
    if (linked.has(key) && (!partial || !linked.get(key))) throw Error("Duplicate whole receipt.");
    linked.set(key, partial);
  }
  const overrides = new Map<string, ReimbursementOverride>();
  for (const [index, row] of rows.slice(1).entries()) {
    if (row.every((value) => value == null || value === "")) continue;
    const [id, rawExpected, receivedMinor, revision] = row;
    const deleted = rawExpected === "Deleted";
    const expectedMinor = deleted || rawExpected == null || rawExpected === "" ? null : rawExpected;
    if (!isExpenseId(id) || overrides.has(id) || typeof revision !== "string" || !revision ||
        (expectedMinor !== null && !isReimbursementAmount(expectedMinor)) ||
        !isReimbursementAmount(receivedMinor) || !validReimbursementAmounts(expectedMinor, receivedMinor)) {
      throw new Error("Invalid or duplicate reimbursement override.");
    }
    const creditId = row[4] || undefined;
    const allocation = row[5];
    const shared = allocation != null && allocation !== "";
    if (shared && (rows[0][5] !== allocationHeader || !creditId || !isReimbursementAmount(allocation) ||
        allocation < 1 || allocation > receivedMinor)) throw new Error("Invalid receipt allocation.");
    const entry: ReimbursementOverride = { ...(deleted ? { deleted } : {}), row: index + 2, revision, expectedMinor, receivedMinor };
    if (creditId !== undefined) {
      if (rows[0][4] !== creditHeader || expectedMinor === null || !receivedMinor) throw Error("Invalid receipt link.");
      if (creditId === allocationMarker) {
        const group = multi.get(id);
        if (!group || group.revision !== revision ||
            [...group.amounts.values()].reduce((sum, n) => sum + n, 0) !== allocation) {
          throw Error("Missing or stale receipt allocations.");
        }
        entry.allocations = Array.from(group.amounts, ([creditId, cents]) => ({ creditId, cents }));
        for (const share of entry.allocations) reserve(share.creditId, true);
        multi.delete(id);
      } else {
        if (!isCreditId(creditId) || creditId === id) throw Error("Invalid reimbursement credit.");
        reserve(creditId, shared);
        entry.creditId = creditId;
        if (shared) entry.allocatedMinor = Number(allocation);
      }
    }
    overrides.set(id, entry);
  }
  if (multi.size) throw Error("Orphaned receipt allocations.");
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
    allocations: sharesFor(override),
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
  const staleLinks = payload.previous
    ? !sameShares(sharesFor(current), payload.previous)
    : !!current?.allocations || (!!current?.creditId && payload.creditId === undefined);
  if (staleLinks || (current?.revision ?? "") !== payload.expectedRevision ||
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
