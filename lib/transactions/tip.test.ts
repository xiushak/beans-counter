import assert from "node:assert/strict";
import test from "node:test";
import { dollars, tipTotal } from "./tip";
test("tip previews use integer cents and the same bill", () => {
  const base = dollars("10.10");
  assert.deepEqual(
    [15, 18, 20].map((p) => tipTotal(base, base, String(p), "percent")),
    [1162, 1192, 1212],
  );
  for (const bad of ["-20", "0.001", "2e3", "NaN", ""])
    assert.equal(dollars(bad), 0);
});

import { parseTransactions, TRANSACTION_HEADER } from "./data";
import { paymentSnapshot } from "./payment";
import { parseWorkbookEdit } from "../workbook/schema";

const id = "abcdef123456";
const source = [
  46000,
  "",
  "Card",
  "1234",
  "Shop",
  "Charge",
  10,
  "Unverified",
  "Dining Out",
  "",
  "",
  id,
  "",
  "https://mail.google.com/mail/u/0/#all/" + id,
];
const [tx] = parseTransactions([TRANSACTION_HEADER, source]);
const header = [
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
const formula =
  "='Payment Adjustments'!A2:D5001+'Payment Adjustments'!F2:I5001";
test("payment revisions include receipts, retain original tip base and reject duplicate identities", () => {
  const manual = [id, 1200, "Settled", "revision", 1000];
  const old = paymentSnapshot(tx, [header, manual], formula)!;
  assert.equal(old.editor.original, 1000);
  assert.equal(
    paymentSnapshot(tx, [header, manual, manual], formula),
    undefined,
  );
  assert.equal(paymentSnapshot(tx, [header], ""), undefined);
  const next = paymentSnapshot(
    tx,
    [header, [...manual, id, 1199, "abcdef987654", 1000]],
    formula,
  )!;
  assert.notEqual(old.editor.revision, next.editor.revision);
  assert.equal(next.editor.receipt, 1199);
  const updated = source.slice();
  updated[6] = 12;
  updated[7] = "Settled";
  assert.equal(
    parseTransactions([TRANSACTION_HEADER, updated])[0].summary.key,
    tx.summary.key,
  );
});
test("manual payments reject invalid signs, precision and statuses", () => {
  const edit = {
    type: "transaction.payment.set",
    requestId: "12345678-1234-4234-8234-123456789abc",
  };
  const payload = {
    id,
    revision: "a".repeat(64),
    cents: 1250,
    status: "Settled",
  };
  assert.ok(parseWorkbookEdit({ ...edit, payload }));
  for (const change of [
    { cents: -1 },
    { cents: 0 },
    { cents: 1.1 },
    { status: "Posted" },
    { revision: "" },
  ])
    assert.equal(
      parseWorkbookEdit({ ...edit, payload: { ...payload, ...change } }),
      null,
    );
});

import { coverageFor } from "./coverage";
import { settlementMutation } from "./payment";
test("custom tips keep tax in the bill and reject invalid bases", () => {
  assert.equal(tipTotal(5400, 5000, "18.5", "percent"), 6325);
  assert.equal(tipTotal(5400, 5000, "4.25", "cash"), 5825);
  assert.equal(tipTotal(5400, 5500, "20", "percent"), 0);
  assert.equal(tipTotal(5400, 5000, "-10", "cash"), 0);
});
test("coverage excludes credits, holds and Venmo and counts receipt amounts separately", () => {
  const x = tx.summary;
  assert.deepEqual(
    coverageFor([
      x,
      { ...x, status: "Receipt verified" },
      { ...x, status: "Settled" },
      { ...x, type: "Credit" },
      { ...x, status: "Pending authorization" },
      { ...x, card: "Venmo" },
    ]).totals,
    { estimated: 1000, receipt: 1000, settled: 1000, assumed: 0 },
  );
});
test("settlement rejects duplicate items and stale selections before returning any writes", () => {
  const { revision } = paymentSnapshot(tx, [header], formula)!.editor;
  const item = { id, revision };
  const request = {
    type: "transaction.settle",
    requestId: "12345678-1234-4234-8234-123456789abc",
  };
  assert.ok(parseWorkbookEdit({ ...request, payload: { items: [item] } }));
  assert.equal(
    parseWorkbookEdit({ ...request, payload: { items: [item, item] } }),
    null,
  );
  assert.throws(() =>
    settlementMutation(
      1,
      [item, { id: "abcd12345678", revision: "stale" }],
      "rev",
      [header],
      formula,
      () => tx,
    ),
  );
  const result = settlementMutation(
    1,
    [item],
    "rev",
    [header],
    formula,
    () => tx,
  );
  assert.equal(result.requests.length, 1);
  assert.match(JSON.stringify(result.requests), /Settled/);
});

import { unsettledStatus, settlementPageSize } from "./coverage";
test("undo settlement keeps verified status only for a matching receipt", () => {
  assert.equal(unsettledStatus(1000, 1000), "Receipt verified");
  assert.equal(unsettledStatus(1000, 900), "Estimated");
  assert.equal(unsettledStatus(1000), "Estimated");
});
test("one full page can settle together, without crossing the limit", () => {
  const request = {
    type: "transaction.settle",
    requestId: "12345678-1234-4234-8234-123456789abc",
  };
  const items = Array.from({ length: settlementPageSize + 1 }, (_, i) => ({
    id: i.toString(16).padStart(16, "0"),
    revision: "a".repeat(64),
  }));
  assert.ok(
    parseWorkbookEdit({ ...request, payload: { items: items.slice(0, -1) } }),
  );
  assert.equal(parseWorkbookEdit({ ...request, payload: { items } }), null);
});

import { monthPlan, monthMutation } from "./month-settlement";
const batch = "12345678-1234-4234-8234-123456789abc";
function charge(i: number, month = "2026-01", category = "Shopping") {
  const key = i.toString(16).padStart(16, "0");
  const row = source.slice();
  row[11] = key;
  row[13] = "https://mail.google.com/mail/u/0/#all/" + key;
  const entry = parseTransactions([TRANSACTION_HEADER, row])[0];
  entry.summary.date = month + "-01";
  entry.summary.category = category;
  return entry;
}
test("month settlement covers multiple pages and excludes future, current, settled, duplicate and tipped rows", () => {
  const many = Array.from({ length: 75 }, (_, i) => charge(i));
  const posted = charge(100);
  posted.summary.status = "Settled";
  const plan = monthPlan(
    [
      ...many,
      charge(85, "2026-04"),
      charge(86, "2026-03"),
      charge(87, "2026-02", "Dining Out"),
      charge(90),
      charge(90),
      posted,
    ],
    [header],
    formula,
    "2026-03",
  );
  assert.deepEqual(
    plan.preview.months.map((m) => m.count),
    [1, 75],
  );
  const edit = {
    revision: plan.preview.revision,
    months: ["2026-01", "2026-02"],
    skipTips: false,
  };
  assert.equal(
    monthMutation(1, [header], plan, edit, batch).requests.length,
    76,
  );
  assert.equal(
    monthMutation(
      1,
      [header],
      plan,
      { ...edit, months: ["2026-01"], skipTips: true },
      batch,
    ).requests.length,
    75,
  );
  assert.throws(() =>
    monthMutation(1, [header], plan, { ...edit, months: ["2026-03"] }, batch),
  );
  assert.throws(() =>
    monthMutation(1, [header], plan, { ...edit, revision: "stale" }, batch),
  );
  assert.ok(
    parseWorkbookEdit({
      type: "transaction.months",
      payload: edit,
      requestId: batch,
    }),
  );
});
test("new receipts and manual edits supersede assumptions and survive undo", () => {
  const txs = [charge(1), charge(2), charge(3)];
  const initial = monthPlan(txs, [header], formula, "2026-03");
  const rows = [
    header,
    ...initial.entries.map((x) => [
      x.id,
      1000,
      "Automatic",
      "assumed:" + batch + ":" + x.stamp,
      1000,
    ]),
  ];
  const plan = monthPlan(txs, rows, formula, "2026-03");
  assert.equal(plan.preview.batches[0].count, 3);
  rows[1].push(rows[1][0], 1050, "abcdef123456", 1000);
  rows[2][3] = "new-revision";
  const updated = monthPlan(txs, rows, formula, "2026-03");
  assert.equal(updated.preview.batches[0].count, 1);
  const undo = { revision: updated.preview.revision, undo: batch };
  const mutation = monthMutation(1, rows, updated, undo, "undo-id");
  assert.equal(mutation.requests.length, 1);
  assert.match(
    JSON.stringify(mutation.requests),
    /"rowIndex":3,"columnIndex":3/,
  );
  assert.throws(() =>
    monthMutation(
      1,
      rows,
      updated,
      { ...undo, revision: plan.preview.revision },
      "undo-id",
    ),
  );
});
