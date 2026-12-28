import assert from "node:assert/strict";
import test from "node:test";
import { SPLIT_HEADERS } from "../planning/data";
import { buildMonthlyReport, categoryTotals } from "../reports/monthly";
import { GROSS_REPORT_HEADER, NET_REPORT_HEADER } from "./report-identity";
import { parseTransactions, TRANSACTION_HEADER } from "./data";
import { reimbursementBalance } from "./reimbursement-data";
import { splitSnapshot, splitMutation } from "./splits";
import { parseWorkbookEdit } from "../workbook/schema";

const id = "12345678abcd";
const source = [
  46000,
  "",
  "Card",
  "1234",
  "Shop",
  "Charge",
  100,
  "Posted",
  "Food",
  "",
  "",
  id,
  "",
  "https://mail.google.com/mail/u/0/#all/" + id,
];
const [tx] = parseTransactions([TRANSACTION_HEADER, source]);
const formula = (i: number) =>
  "=IF(R" + i + '="","",LET(original,AN6:AN4000,total,SUMIF($R$7:$R$206,R' + i + ',$S$7:$S$206),"Ready"))';
const report = "=FILTER('Transaction Review'!R7:V206,'Transaction Review'!W7:W206=\"Ready\")";
const rows = [SPLIT_HEADERS, ...[7, 8, 9].map((i) => ["", "", "", "", "", formula(i)])];
const options = [
  { category: "Food", subcategories: ["Fruit"] },
  { category: "Home", subcategories: [] },
];
const parts = [
  { category: "Food", subcategory: "Fruit", tag: "", cents: 6000 },
  { category: "Home", subcategory: "", tag: "", cents: 4000 },
];
const edit = { id, revision: splitSnapshot(tx, rows, report)!.revision, parts };

test("only R:V changes, a stale split fails and removing the last split restores the base", () => {
  const plan = splitMutation(1, tx, rows, report, options, edit, 100);
  assert.equal(plan.requests.length, 2);
  const saved = [
    SPLIT_HEADERS,
    ...plan.requests.map((request, i) => {
      const cell = request.updateCells as {
        start: { columnIndex: number };
        rows: { values: { userEnteredValue?: { numberValue?: number; stringValue?: string } }[] }[];
      };
      assert.equal(cell.start.columnIndex, 17);
      assert.equal(cell.rows[0].values.length, 5);
      return [
        ...cell.rows[0].values.map(
          (v) => v.userEnteredValue?.numberValue ?? v.userEnteredValue?.stringValue ?? "",
        ),
        formula(i + 7),
      ];
    }),
  ];
  assert.throws(() => splitMutation(1, tx, saved, report, options, edit, 100), /changed/);
  const current = splitSnapshot(tx, saved, report)!;
  assert.deepEqual(current.parts, parts);
  assert.equal(
    splitMutation(1, tx, saved, report, options, { id, revision: current.revision, parts: [] }, 100).requests
      .length,
    2,
  );
  assert.throws(() => splitMutation(1, tx, rows, report, options, edit, 3995), /room/);
  assert.throws(() => splitMutation(1, tx, rows, "", options, edit, 100), /changed/);
});
test("reject wrong sign, single, off by one cent, stale category and malformed requests", () => {
  for (const values of [[-1, 10001], [10000], [6000, 4001], [6000, 0]]) {
    const bad = values.map((cents, i) => ({ ...parts[i], cents }));
    assert.throws(() => splitMutation(1, tx, rows, report, options, { ...edit, parts: bad }, 100));
  }
  assert.throws(() => splitMutation(1, tx, rows, report, options.slice(0, 1), edit, 100));
  const request = {
    type: "transaction.split.set",
    requestId: "01234567-89ab-4cde-8abc-0123456789ab",
    payload: edit,
  };
  assert.ok(parseWorkbookEdit(request));
  assert.equal(
    parseWorkbookEdit({ ...request, payload: { ...edit, parts: [parts[0], { ...parts[1], cents: 0.1 }] } }),
    null,
  );
});
test("one gross charge, two ready rows and a partial refund reconcile independently of repayments", () => {
  const allocations = parts.map((p) => [
    46000,
    "Card",
    "Shop",
    "Charge",
    p.cents / 100,
    "Posted",
    p.category,
    p.subcategory,
    "",
    id,
    "",
    "",
    p.cents / 100,
  ]);
  const refund = [
    46001,
    "Card",
    "Shop",
    "Credit",
    -20,
    "Pending refund",
    "Food",
    "",
    "",
    "abcdef123456",
    "",
    "",
    -20,
  ];
  const result = buildMonthlyReport(
    [
      [GROSS_REPORT_HEADER, source.slice(0, 7)],
      [NET_REPORT_HEADER, ...allocations, refund],
    ],
    "2025-12",
  );
  assert.ok(result.status === "ready");
  assert.equal(result.contributions.gross.length, 1);
  assert.equal(result.grossCardChargesMinor, 10000);
  assert.equal(reimbursementBalance(10000, 3000, 1500).owed, 1500);
  assert.equal(result.netBudgetSpendingMinor, 8000);
  assert.equal(
    categoryTotals(result.contributions.net).reduce((n, c) => n + c.amountMinor, 0),
    8000,
  );
});

test("formula drift and a changed source identity invalidate open split drafts", () => {
  assert.equal(splitSnapshot(tx, rows, report.slice(1)), undefined);
  assert.throws(() => splitMutation(1, tx, rows, report + " ", options, edit, 10), /changed/);
  const modified = rows.map((row, i) => i === 1 ? [...row.slice(0, 5), formula(7) + " "] : row);
  assert.throws(() => splitMutation(1, tx, modified, report, options, edit, 10), /changed/);
  const wrong = { ...tx, cells: [...source.slice(0, 13), "https://mail.google.com/mail/u/0/#all/abcdef123456"] };
  assert.equal(splitSnapshot(wrong, rows, report), undefined);
});

test("credit splits keep negative cents exactly and reject a prior purchase snapshot", () => {
  const credit = [...source];
  credit[0] = 46388;
  credit[5] = "Credit";
  credit[6] = -19.99;
  const [refund] = parseTransactions([TRANSACTION_HEADER, credit]);
  const change = { id, revision: splitSnapshot(refund, rows, report)!.revision,
    parts: [{ ...parts[0], cents: -1000 }, { ...parts[1], cents: -999 }] };
  assert.equal(splitMutation(1, refund, rows, report, options, change, 10).requests.length, 2);
  assert.throws(() => splitMutation(1, refund, rows, report, options, edit, 10), /changed/);
});
