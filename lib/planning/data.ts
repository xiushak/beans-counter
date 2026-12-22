import { reimbursementBalance, type ReimbursementOverride } from "../transactions/reimbursement-data";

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

function dataRows(rows: SheetRows, headers: readonly string[]) {
  const [head, ...body] = rows;
  if (!headers.every((header, index) => head?.[index] === header)) {
    throw new Error("Unexpected planning headers.");
  }
  return body;
}

function text(value: unknown): string {
  if (value == null || value === "") return "";
  if (typeof value !== "string" || SHEET_ERRORS.test(value.trim())) throw new Error("Invalid planning text.");
  return value.trim();
}

function money(value: unknown): number | null {
  if (value == null || value === "") return null;
  if (typeof value !== "number") throw new Error("Invalid planning amount.");
  const rounded = Math.round(value * 100);
  if (!Number.isSafeInteger(rounded)) throw new Error("Invalid planning amount.");
  return rounded === 0 ? 0 : rounded;
}

function date(value: unknown): string | null {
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

export function readSubscriptions([schedule, recurring]: readonly SheetRows[]) {
  const bills = dataRows(schedule, SCHEDULE_HEADERS).flatMap((row, index) => {
    const name = text(row[0]);
    if (!name) return [];
    return [{
      key: index, name, direction: text(row[1]), amount: money(row[2]), frequency: text(row[3]), nextDate: date(row[4]),
      cashAccount: text(row[5]), card: text(row[6]), included: subscriptionIncluded(row[7]),
      status: text(row[8]), notes: text(row[9]),
    }];
  }).sort((a, b) => (a.nextDate ?? "9999").localeCompare(b.nextDate ?? "9999"));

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

export function readReimbursementCharges(reimbursements: SheetRows) {
  return dataRows(reimbursements, REIMBURSEMENT_HEADERS).flatMap((row, index) => {
    const transactionId = text(row[0]);
    if (!transactionId) return [];
    return [{
      key: index, transactionId, date: date(row[1]), merchant: text(row[2]), original: money(row[3]),
      expected: money(row[4]), received: money(row[5]), owed: money(row[6]), net: money(row[8]), status: text(row[9]),
    }];
  });
}

type ReimbursementView = {
  overrides: ReadonlyMap<string, ReimbursementOverride>;
  verifiedCharges: ReadonlyMap<string, { date: string; merchant: string; amountMinor: number }>;
  isDeleted: (transactionId: string) => boolean;
};

export function readReimbursements([reimbursements, allocations]: readonly SheetRows[], view?: ReimbursementView) {
  const workbookCharges = readReimbursementCharges(reimbursements);
  const existingCounts = new Map<string, number>();
  for (const { transactionId } of workbookCharges) {
    existingCounts.set(transactionId, (existingCounts.get(transactionId) ?? 0) + 1);
  }

  function manualBalance(transactionId: string, original: number) {
    const override = view?.overrides.get(transactionId);
    if (!override || override.expectedMinor === null || override.expectedMinor > original || override.receivedMinor > original) {
      return null;
    }
    return reimbursementBalance(original, override.expectedMinor, override.receivedMinor);
  }

  const charges = workbookCharges.filter(({ transactionId }) => !view?.isDeleted(transactionId)).map((charge) => {
    const source = view?.verifiedCharges.get(charge.transactionId);
    const balance = source && charge.original === source.amountMinor && existingCounts.get(charge.transactionId) === 1
      ? manualBalance(charge.transactionId, source.amountMinor) : null;
    return {
      ...charge,
      ...balance,
      manuallyTracked: balance !== null,
      transactionKey: source ? `email-${charge.transactionId}` : undefined,
    };
  });

  if (view) {
    for (const transactionId of view.overrides.keys()) {
      if (existingCounts.has(transactionId) || view.isDeleted(transactionId)) continue;
      const source = view.verifiedCharges.get(transactionId);
      if (!source) continue;
      const balance = manualBalance(transactionId, source.amountMinor);
      if (balance) {
        charges.push({
          key: workbookCharges.length + charges.length, transactionId, date: source.date, merchant: source.merchant,
          original: source.amountMinor, ...balance, transactionKey: `email-${transactionId}`, manuallyTracked: true,
        });
      }
    }
  }
  charges.sort((a, b) => (b.date ?? "").localeCompare(a.date ?? ""));

  const splits = dataRows(allocations, SPLIT_HEADERS).flatMap((row, index) => {
    const transactionId = text(row[0]);
    if (!transactionId || view?.isDeleted(transactionId)) return [];
    return [{
      key: index, transactionId, amount: money(row[1]), category: text(row[2]),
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
