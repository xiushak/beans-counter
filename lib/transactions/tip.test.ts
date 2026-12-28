import assert from "node:assert/strict";
import test from "node:test";
import { dollars, withTip } from "./tip";
test("tip previews use integer cents and the same bill", () => {
  const base = dollars("10.10");
  assert.deepEqual(
    [15, 18, 20].map((p) => withTip(base, p)),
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
