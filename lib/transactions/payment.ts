import { paymentState } from "./coverage";
import { createHash } from "node:crypto";
import { hasCategoryEmail } from "./category-overrides";
import {
  TRANSACTION_RANGE,
  parseTransactions,
  indexTransactionsById,
  type ParsedTransaction,
} from "./data";
import {
  readSheetValues,
  updateRow,
  WorkbookWriteError,
  type WorkbookWriteAccess,
  type WorkbookTab,
} from "../workbook/sheets";
import { readTransactionDeletions } from "./deletion-workbook";
import { isTransactionDeleted } from "./deletion";

export const paymentTab = "Payment Adjustments";
const headers = [
  "Transaction ID",
  "Cents",
  "Status",
  "Revision",
  "Base cents",
  "Alert ID",
  "Receipt cents",
  "Receipt ID",
  "Original cents",
];
export type PaymentEdit = {
  id: string;
  revision: string;
  cents: number;
  status: "Estimated" | "Settled" | "Receipt verified" | "Automatic";
};
export type PaymentEditor = {
  id: string;
  revision: string;
  manual: boolean;
  assumption?: string;
  receipt?: number;
  subtotal?: number;
  tip?: number;
  original: number;
};
type Rows = readonly (readonly unknown[])[];
export function paymentSnapshot(
  tx: ParsedTransaction,
  rows: Rows,
  formula: unknown,
) {
  const id = tx.cells[11];
  if (
    !hasCategoryEmail(id, tx.cells[13]) ||
    tx.summary.card === "Venmo" ||
    tx.summary.type !== "Charge" ||
    tx.summary.amountMinor <= 0 ||
    !headers.every((h, i) => (rows[0]?.[i] ?? "") === h) ||
    typeof formula !== "string" ||
    !formula.includes("'Payment Adjustments'!A2:D5001") ||
    !formula.includes("'Payment Adjustments'!F2:I5001")
  )
    return;
  const manual = rows.filter((r) => r[0] === id),
    receipts = rows.filter((r) => r[5] === id);
  if (manual.length > 1 || receipts.length > 1) return;
  const row = manual[0],
    receipt = receipts[0];
  if (
    row &&
    (!Number.isSafeInteger(row[4]) ||
      !Number.isSafeInteger(row[1]) ||
      !["Estimated", "Settled", "Receipt verified", "Automatic"].includes(
        String(row[2]),
      ) ||
      !row[3])
  )
    return;
  if (
    receipt &&
    (!Number.isSafeInteger(receipt[6]) || !Number.isSafeInteger(receipt[8]))
  )
    return;
  const revision = createHash("sha256")
    .update(
      JSON.stringify([
        id,
        tx.cells.slice(0, 8),
        row?.slice(0, 5),
        receipt?.slice(5, 11),
      ]),
    )
    .digest("hex");
  const active = !!row && row[2] !== "Automatic";
  const stamp = createHash("sha256")
    .update(
      JSON.stringify([
        id,
        tx.cells.slice(0, 8),
        active ? row.slice(1, 3) : null,
        receipt?.slice(5, 11),
      ]),
    )
    .digest("hex");
  const marker = /^assumed:([a-f0-9-]{36}):([a-f0-9]{64})$/i.exec(
    String(row?.[3]),
  );
  const editor: PaymentEditor = {
    assumption: marker?.[2] === stamp ? marker[1] : undefined,
    id,
    revision,
    manual: active,
    subtotal:
      typeof receipt?.[9] === "number" && rows[0][9] === "Subtotal cents"
        ? receipt[9]
        : undefined,
    tip:
      typeof receipt?.[10] === "number" && rows[0][10] === "Tip cents"
        ? receipt[10]
        : undefined,
    receipt: receipt?.[6] as number | undefined,
    original: Number(receipt?.[8] ?? row?.[4] ?? tx.summary.amountMinor),
  };
  return { editor, stamp, line: row ? rows.indexOf(row) + 1 : 0 };
}
export async function paymentRead(
  access: WorkbookWriteAccess,
  tx: ParsedTransaction,
) {
  const [rows, formula] = await readSheetValues(
    access,
    ["'Payment Adjustments'!A1:K5001", "'Budget Data'!A6"],
    "FORMULA",
  );
  return paymentSnapshot(tx, rows, formula[0]?.[0]);
}
export async function planPayment(
  access: WorkbookWriteAccess,
  tabs: WorkbookTab[],
  edit: PaymentEdit,
  revision: string,
) {
  const tab = tabs.find((t) => t.title === paymentTab);
  if (!tab)
    throw new WorkbookWriteError("Payment adjustments are not enabled.", 422);
  const [[ledger, splits, refunds, claims], deleted] = await Promise.all([
    readSheetValues(access, [
      TRANSACTION_RANGE,
      "'Transaction Review'!R7:R206",
      "'Refund Links'!B2:B1000",
      "'Transaction Reimbursements'!A2:A5001",
    ]),
    readTransactionDeletions(access.token, tabs),
  ]);
  const tx = indexTransactionsById(parseTransactions(ledger)).get(edit.id);
  const current = tx && (await paymentRead(access, tx));
  if (
    !tx ||
    !current ||
    current.editor.revision !== edit.revision ||
    isTransactionDeleted(deleted, edit.id)
  )
    throw new WorkbookWriteError("Payment changed. Reload before saving.", 409);
  if (
    (edit.status === "Automatic" || edit.cents !== tx.summary.amountMinor) &&
    [splits, refunds, claims].some((rows) => rows.some((r) => r[0] === edit.id))
  )
    throw new WorkbookWriteError(
      "Review linked splits, refunds or reimbursements before changing the total.",
      422,
    );
  const values = [
    edit.id,
    edit.cents,
    edit.status,
    revision,
    current.editor.original,
  ];
  const [occupied, formula] = await readSheetValues(
    access,
    ["'Payment Adjustments'!A1:K5001", "'Budget Data'!A6"],
    "FORMULA",
  );
  if (
    paymentSnapshot(tx, occupied, formula[0]?.[0])?.editor.revision !==
    edit.revision
  )
    throw new WorkbookWriteError("Payment changed. Reload before saving.", 409);
  const line =
    current.line ||
    occupied.reduce(
      (last, row, i) =>
        row.slice(0, 5).some((x) => x !== "" && x != null) ? i + 2 : last,
      2,
    );
  if (
    line > 5001 ||
    (current.line
      ? occupied[line - 1]?.[0] !== edit.id
      : occupied.some((r) => r[0] === edit.id))
  )
    throw new WorkbookWriteError("Payment storage changed or is full.", 409);
  return {
    requests: [updateRow(tab.sheetId, line, 1, values)],
    audit: [
      edit.id,
      JSON.stringify([tx.summary.amountMinor, tx.summary.status]),
      JSON.stringify(values.slice(1, 3)),
    ] as [string, string, string],
  };
}

export type Settlement = { id: string; revision: string };
export async function planSettlement(
  access: WorkbookWriteAccess,
  tabs: WorkbookTab[],
  items: Settlement[],
  revision: string,
) {
  const tab = tabs.find((t) => t.title === paymentTab);
  if (!tab)
    throw new WorkbookWriteError("Payment adjustments are not enabled.", 422);
  const [[ledger], deleted, [rows, formula]] = await Promise.all([
    readSheetValues(access, [TRANSACTION_RANGE]),
    readTransactionDeletions(access.token, tabs),
    readSheetValues(
      access,
      ["'Payment Adjustments'!A1:K5001", "'Budget Data'!A6"],
      "FORMULA",
    ),
  ]);
  const byId = indexTransactionsById(parseTransactions(ledger));
  return settlementMutation(
    tab.sheetId,
    items,
    revision,
    rows,
    formula[0]?.[0],
    (id) => (isTransactionDeleted(deleted, id) ? null : byId.get(id)),
  );
}

export function settlementMutation(
  sheet: number,
  items: Settlement[],
  revision: string,
  rows: Rows,
  formula: unknown,
  lookup: (id: string) => ParsedTransaction | null | undefined,
) {
  let next = rows.reduce(
    (last, row, i) =>
      row.slice(0, 5).some((x) => x !== "" && x != null) ? i + 2 : last,
    2,
  );
  const before = items.map(({ id, revision }) => {
    const tx = lookup(id);
    const snapshot = tx && paymentSnapshot(tx, rows, formula);
    if (
      !tx ||
      !snapshot ||
      snapshot.editor.id !== id ||
      snapshot.editor.revision !== revision ||
      paymentState(tx.summary) === "settled" ||
      !paymentState(tx.summary)
    )
      throw new WorkbookWriteError(
        "A selected charge changed. Reload before settling.",
        409,
      );
    const line = snapshot.line || next++;
    if (line > 5001)
      throw new WorkbookWriteError("Payment storage is full.", 409);
    return {
      id,
      line,
      cents: tx.summary.amountMinor,
      status: tx.summary.status,
      original: snapshot.editor.original,
    };
  });
  return {
    requests: before.map((x) =>
      updateRow(sheet, x.line, 1, [
        x.id,
        x.cents,
        "Settled",
        revision,
        x.original,
      ]),
    ),
    audit: [
      JSON.stringify(items.map((x) => x.id)),
      JSON.stringify(before),
      "Settled",
    ] as [string, string, string],
  };
}
