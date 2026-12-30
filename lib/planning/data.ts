import {
  isReimbursementAmount, resolveReimbursement, type ReimbursementFigures, type ReimbursementOverride,
} from "../transactions/reimbursement-data";
import type { TransactionSummary } from "../transactions/types";

type SheetRow = readonly unknown[];
type SheetRows = readonly SheetRow[];

export const SCHEDULE_HEADERS = [
  "Name", "Direction", "Amount (USD)", "Frequency", "Next date", "Cash account", "Card", "Include", "Status", "Notes",
];
export const RECURRING_HEADERS = [
  "Service", "Card alerts", "Last card alert", "Avg card charge", "Latest evidence email", "Email amount",
  "Cadence evidence", "Next stated renewal", "Next stated price", "Evidence / status", "Source",
];
export const REIMBURSEMENT_HEADERS = [
  "Transaction ID", "Charge date", "Merchant", "Original charge", "Expected back", "Received",
  "Still owed", "Your share", "Net paid", "Status", "Monthly tab",
];
export const SPLIT_HEADERS = ["Transaction ID", "Signed amount", "Category", "Subcategory", "Tag", "Split status"];

const SHEET_ERRORS = /^#(?:REF!|N\/A|DIV\/0!|VALUE!|NAME\?|NUM!|NULL!|ERROR!)$/;

export function dataRows(rows: SheetRows, headers: readonly string[]) {
  const [head, ...body] = rows;
  if (!headers.every((header, index) => head?.[index] === header)) {
    throw new Error("Unexpected planning headers.");
  }
  return body;
}

export function text(value: unknown): string {
  if (value == null || value === "") return "";
  if (typeof value !== "string" || SHEET_ERRORS.test(value.trim())) throw new Error("Invalid planning text.");
  return value.trim();
}

export function money(value: unknown): number | null {
  if (value == null || value === "") return null;
  if (typeof value !== "number") throw new Error("Invalid planning amount.");
  const rounded = Math.round(value * 100);
  if (!Number.isSafeInteger(rounded)) throw new Error("Invalid planning amount.");
  return rounded === 0 ? 0 : rounded;
}

export function date(value: unknown): string | null {
  if (value == null || value === "") return null;
  if (typeof value !== "number" || !Number.isInteger(value) || value <= 0 || value > 2_958_465) {
    throw new Error("Invalid planning date.");
  }
  return new Date((value - 25_569) * 86_400_000).toISOString().slice(0, 10);
}

function count(value: unknown): number | null {
  if (value == null || value === "") return null;
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 0) throw new Error("Invalid alert count.");
  return value;
}

function subscriptionIncluded(value: unknown): boolean {
  if (typeof value === "boolean") return value;
  if (value == null || value === "") return false;
  throw new Error("Invalid subscription inclusion flag.");
}

export function readSchedule(schedule: SheetRows) {
  return dataRows(schedule, SCHEDULE_HEADERS).flatMap((row, index) => {
    const name = text(row[0]);
    if (!name) return [];
    return [{
      key: index, name, direction: text(row[1]), amount: money(row[2]), frequency: text(row[3]), nextDate: date(row[4]),
      cashAccount: text(row[5]), card: text(row[6]), included: subscriptionIncluded(row[7]),
      status: text(row[8]), notes: text(row[9]),
    }];
  }).sort((a, b) => (a.nextDate ?? "9999").localeCompare(b.nextDate ?? "9999"));
}

export function readSubscriptions([schedule, recurring]: readonly SheetRows[]) {
  const bills = readSchedule(schedule);
  const detected = dataRows(recurring, RECURRING_HEADERS).flatMap((row, index) => {
    const name = text(row[0]);
    if (!name) return [];
    return [{
      key: index, name, alerts: count(row[1]), lastAlert: date(row[2]), average: money(row[3]),
      lastEmail: date(row[4]), emailAmount: money(row[5]), frequency: text(row[6]),
      nextRenewal: date(row[7]), renewalPrice: money(row[8]), status: text(row[9]),
    }];
  });
  return { bills, detected };
}

function readReimbursementRow(row: SheetRow) {
  try {
    const originalMinor = money(row[3]);
    const expectedMinor = money(row[4]);
    const receivedMinor = money(row[5]);
    const owedMinor = money(row[6]);
    const netMinor = money(row[8]);
    for (const amount of [originalMinor, expectedMinor, receivedMinor]) {
      if (amount !== null && !isReimbursementAmount(amount)) {
        return null;
      }
    }
    return {
      balance: { originalMinor, expectedMinor, receivedMinor, owedMinor, netMinor, status: text(row[9]) },
      date: date(row[1]),
      merchant: text(row[2]),
    };
  } catch {
    return null;
  }
}

type WorkbookReimbursement = {
  date: string | null;
  merchant: string;
  balances: (ReimbursementFigures | null)[];
};

export function readReimbursementCharges(reimbursements: SheetRows) {
  const charges = new Map<string, WorkbookReimbursement>();
  for (const row of dataRows(reimbursements, REIMBURSEMENT_HEADERS)) {
    const transactionId = text(row[0]);
    if (!transactionId) continue;
    const parsed = readReimbursementRow(row);
    const existing = charges.get(transactionId);
    if (existing) {
      existing.balances.push(parsed?.balance ?? null);
    } else {
      charges.set(transactionId, {
        date: parsed?.date ?? null, merchant: parsed?.merchant ?? "", balances: [parsed?.balance ?? null],
      });
    }
  }
  return charges;
}

type VerifiedCharge = { key?: string } & Pick<TransactionSummary, "date" | "timeEt" | "merchant" | "amountMinor" | "category" | "subcategory">;

type ReimbursementView = {
  overrides: ReadonlyMap<string, ReimbursementOverride>;
  verifiedCharges: ReadonlyMap<string, VerifiedCharge> | undefined;
  isDeleted: (transactionId: string) => boolean;
};

export function readReimbursements([reimbursements, allocations]: readonly SheetRows[], view?: ReimbursementView) {
  if (view && !view.verifiedCharges && [...view.overrides].some(([id, override]) =>
    override.expectedMinor !== null && !view.isDeleted(id))) {
    throw new Error("Active reimbursement overrides require verified charges.");
  }
  const workbookCharges = readReimbursementCharges(reimbursements);
  const transactionIds = new Set([...workbookCharges.keys(), ...(view?.overrides.keys() ?? [])]);
  const charges = [...transactionIds].flatMap((transactionId) => {
    if (view?.isDeleted(transactionId) || view?.overrides.get(transactionId)?.deleted) return [];
    const workbook = workbookCharges.get(transactionId);
    const canonical = view?.verifiedCharges?.get(transactionId);
    const resolved = resolveReimbursement({
      originalMinor: canonical?.amountMinor, workbook: workbook?.balances ?? [],
      override: view?.overrides.get(transactionId),
    });
    if (!workbook && !resolved.balance) return [];
    const verified = resolved.issue === "workbook" ? undefined : canonical;
    return [{
      key: `${workbook ? "workbook" : "manual"}:${transactionId}`,
      transactionId,
      date: verified?.date ?? workbook?.date ?? null,
      merchant: verified?.merchant ?? workbook?.merchant ?? "",
      timeEt: verified?.timeEt,
      category: verified?.category,
      subcategory: verified?.subcategory,
      original: resolved.balance?.originalMinor ?? null,
      expected: resolved.balance?.expectedMinor ?? null,
      received: resolved.balance?.receivedMinor ?? null,
      owed: resolved.balance?.owedMinor ?? null,
      net: resolved.balance?.netMinor ?? null,
      status: resolved.balance?.status ?? "",
      issue: resolved.issue,
      manuallyTracked: resolved.source === "manual",
      transactionKey: verified && /^(manual|bank)-/.test(transactionId) ? verified.key : verified ? `email-${transactionId}` : undefined,
    }];
  }).sort((a, b) => (b.date ?? "").localeCompare(a.date ?? ""));

  const splits = dataRows(allocations, SPLIT_HEADERS).flatMap((row, index) => {
    const transactionId = text(row[0]);
    if (!transactionId || view?.isDeleted(transactionId)) return [];
    return [{
      key: `split:${index}`, transactionId, amount: money(row[1]), category: text(row[2]),
      subcategory: text(row[3]), tag: text(row[4]), status: text(row[5]),
    }];
  });

  function total(field: "received" | "owed") {
    const known = charges.flatMap((charge) => charge[field] ?? []);
    if (!known.length) return null;
    const amount = known.reduce((sum, value) => sum + value, 0);
    if (!Number.isSafeInteger(amount)) throw new Error("Planning total exceeds safe precision.");
    return amount;
  }

  return { charges, splits, totals: { received: total("received"), owed: total("owed") } };
}
