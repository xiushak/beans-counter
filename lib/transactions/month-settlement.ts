import { createHash } from "node:crypto";
import { chartToday } from "../charts/ranges";
import {
  readSheetValues,
  updateRow,
  WorkbookWriteError,
  type WorkbookTab,
  type WorkbookWriteAccess,
} from "../workbook/sheets";
import {
  indexTransactionsById,
  parseTransactions,
  TRANSACTION_RANGE,
  type ParsedTransaction,
} from "./data";
import { paymentSnapshot, paymentTab } from "./payment";
import { paymentState } from "./coverage";
import { isTransactionDeleted } from "./deletion";
import { readTransactionDeletions } from "./deletion-workbook";

export type MonthEdit = { revision: string } & (
  { months: string[]; skipTips: boolean } | { undo: string }
);
type Total = { count: number; cents: number };
type Bucket = Total & { month: string; tips: Total };
export type MonthPreview = {
  revision: string;
  months: Bucket[];
  batches: (Total & { batch: string; months: string[] })[];
};
type Rows = readonly (readonly unknown[])[];
const empty = () => ({ count: 0, cents: 0 });
function add(t: Total, cents: number) {
  t.count++;
  t.cents += cents;
}

export function monthPlan(
  transactions: ParsedTransaction[],
  rows: Rows,
  formula: unknown,
  current = chartToday().slice(0, 7),
) {
  const byId = indexTransactionsById(transactions);
  const months = new Map<string, Bucket>();
  const batches = new Map<string, MonthPreview["batches"][number]>();
  const entries = transactions
    .flatMap((tx) => {
      const id = tx.cells[11],
        state = paymentState(tx.summary),
        month = tx.summary.date.slice(0, 7);
      if (
        !state ||
        state === "settled" ||
        month >= current ||
        typeof id !== "string" ||
        byId.get(id) !== tx
      )
        return [];
      const snapshot = paymentSnapshot(tx, rows, formula);
      if (!snapshot) return [];
      const { line, editor } = snapshot;
      const tips =
        /dining out|restaurant|food delivery|rideshare|taxi|lyft|uber|doordash|grubhub|instacart|salon|barber|spa\b/i.test(
          [
            tx.summary.category,
            tx.summary.subcategory,
            tx.summary.merchant,
          ].join(" "),
        );
      const cents = tx.summary.amountMinor,
        batch = editor.assumption;
      if (batch) {
        const group = batches.get(batch) ?? {
          batch,
          months: [] as string[],
          ...empty(),
        };
        if (!group.months.includes(month)) group.months.push(month);
        add(group, cents);
        batches.set(batch, group);
      } else {
        const group = months.get(month) ?? { month, ...empty(), tips: empty() };
        add(group, cents);
        if (tips) add(group.tips, cents);
        months.set(month, group);
      }
      return [
        {
          id,
          month,
          line,
          tips,
          cents,
          batch,
          revision: editor.revision,
          stamp: snapshot.stamp,
        },
      ];
    })
    .sort((a, b) => a.id.localeCompare(b.id));
  const revision = createHash("sha256")
    .update(JSON.stringify([current, entries]))
    .digest("hex");
  const preview: MonthPreview = {
    revision,
    months: [...months.values()].sort((a, b) => b.month.localeCompare(a.month)),
    batches: [...batches.values()],
  };
  return { entries, preview };
}

export function monthMutation(
  sheet: number,
  rows: Rows,
  plan: ReturnType<typeof monthPlan>,
  edit: MonthEdit,
  requestId: string,
) {
  const selected = plan.entries.filter((x) =>
    "undo" in edit
      ? x.batch === edit.undo
      : !x.batch &&
        edit.months.includes(x.month) &&
        (!edit.skipTips || !x.tips),
  );
  if (
    edit.revision !== plan.preview.revision ||
    !selected.length ||
    ("months" in edit &&
      edit.months.some((m) => !selected.some((x) => x.month === m)))
  )
    throw new WorkbookWriteError(
      "Payments changed. Reload and review the months again.",
      409,
    );
  let next = rows.reduce(
    (last, row, i) =>
      row.slice(0, 5).some((x) => x !== "" && x != null) ? i + 2 : last,
    2,
  );
  const requests = selected.map((x) => {
    const line = x.line || next++;
    if (line > 5001)
      throw new WorkbookWriteError("Payment storage is full.", 409);
    // A revision marker leaves the automatic lookup and any manual values intact.
    const revision =
      "undo" in edit ? requestId : "assumed:" + requestId + ":" + x.stamp;
    return x.line
      ? updateRow(sheet, line, 4, [revision])
      : updateRow(sheet, line, 1, [
          x.id,
          x.cents,
          "Automatic",
          revision,
          x.cents,
        ]);
  });
  return {
    requests,
    audit: [
      "Previous months",
      JSON.stringify(edit),
      JSON.stringify({
        count: selected.length,
        cents: selected.reduce((n, x) => n + x.cents, 0),
      }),
    ] as [string, string, string],
  };
}

export async function planMonths(
  access: WorkbookWriteAccess,
  tabs: WorkbookTab[],
  edit: MonthEdit,
  requestId: string,
) {
  const tab = tabs.find((t) => t.title === paymentTab);
  if (!tab)
    throw new WorkbookWriteError("Payment adjustments unavailable.", 422);
  const [[ledger], deleted, [rows, formula]] = await Promise.all([
    readSheetValues(access, [TRANSACTION_RANGE]),
    readTransactionDeletions(access.token, tabs),
    readSheetValues(
      access,
      ["'Payment Adjustments'!A1:K5001", "'Budget Data'!A6"],
      "FORMULA",
    ),
  ]);
  const transactions = parseTransactions(ledger).filter(
    (tx) => !isTransactionDeleted(deleted, tx.cells[11]),
  );
  return monthMutation(
    tab.sheetId,
    rows,
    monthPlan(transactions, rows, formula[0]?.[0]),
    edit,
    requestId,
  );
}
