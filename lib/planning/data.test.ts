import assert from "node:assert/strict";
import test from "node:test";
import {
  readReimbursements, readSubscriptions, RECURRING_HEADERS, REIMBURSEMENT_HEADERS, SCHEDULE_HEADERS, SPLIT_HEADERS,
} from "./data";

test("distinguishes confirmed schedule rows from recurring-charge evidence", () => {
  const result = readSubscriptions([
    [SCHEDULE_HEADERS, ["", null, null, null, null, null, null, false],
      ["Monthly bill", "Outflow", 19.99, "Monthly", 46380, "", "Sample card", true]],
    [RECURRING_HEADERS, ["Sample service", 2, 46370, 10.666, 46371, null, "Monthly", null, null, "Detected"]],
  ]);
  assert.equal(result.bills.length, 1);
  assert.equal(result.bills[0].amount, 1999);
  assert.equal(result.bills[0].included, true);
  assert.equal(result.detected.length, 1);
  assert.equal(result.detected[0].average, 1067);
  assert.equal(result.detected[0].renewalPrice, null);
});

test("accepts boolean and blank subscription flags and rejects invalid cell values", () => {
  const readInclude = (value: unknown) => readSubscriptions([
    [SCHEDULE_HEADERS, ["Sample bill", "", "", "", "", "", "", value]],
    [RECURRING_HEADERS],
  ]).bills[0].included;

  assert.equal(readInclude(true), true);
  for (const value of [false, "", null, undefined]) {
    assert.equal(readInclude(value), false);
  }
  for (const value of ["#REF!", "TRUE", 0]) {
    assert.throws(() => readInclude(value), /Invalid subscription inclusion flag/);
  }
});

test("preserves missing reimbursement balances, actual zeros, and negative splits", () => {
  const result = readReimbursements([
    [REIMBURSEMENT_HEADERS, ["test-a", 46370, "Sample A", 40, null, 10, null, null, 30, "Untracked"],
      ["test-b", 46371, "Sample B", 20, 10, 10, 0, 10, 10, "Paid"]],
    [SPLIT_HEADERS, ["test-a", -5.20, "Dining", "", "", "Ready"]],
  ]);
  assert.equal(result.charges[1].expected, null);
  assert.equal(result.charges[1].owed, null);
  assert.equal(result.totals.received, 2000);
  assert.equal(result.totals.owed, 0);
  assert.equal(result.splits[0].amount, -520);
  const untracked = readReimbursements([[REIMBURSEMENT_HEADERS, ["test-a", 46370, "", 40]], [SPLIT_HEADERS]]);
  assert.equal(untracked.totals.owed, null);
  assert.equal(untracked.totals.received, null);
});

test("keeps an empty workbook separate from invalid ranges or formula results", () => {
  const empty = readReimbursements([[REIMBURSEMENT_HEADERS], [SPLIT_HEADERS]]);
  assert.deepEqual(empty.charges, []);
  assert.deepEqual(empty.splits, []);
  assert.throws(() => readSubscriptions([SCHEDULE_HEADERS.map((field) => [field]), [RECURRING_HEADERS]]));
  assert.throws(() => readReimbursements([
    [REIMBURSEMENT_HEADERS, ["test-a", 46370, "Sample", 40, "", "#REF!"]],
    [SPLIT_HEADERS],
  ]));
});
