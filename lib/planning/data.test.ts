import assert from "node:assert/strict";
import test from "node:test";
import { readReimbursementOverrides, reimbursementTabDefinition } from "../transactions/reimbursement-data";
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
  const invalid = readReimbursements([
    [REIMBURSEMENT_HEADERS, ["test-a", 46370, "Sample", 40, "", "#REF!"]],
    [SPLIT_HEADERS],
  ]);
  assert.equal(invalid.charges[0].issue, "workbook");
  assert.equal(invalid.charges[0].received, null);
  assert.equal(invalid.totals.received, null);
});

test("shows manually tracked reimbursements once and keeps deleted charges out of active balances", () => {
  const [existing, added, deleted, unverified] = ["abc123abc123", "abc123abc124", "abc123abc125", "abc123abc126"];
  const verifiedCharges = new Map([existing, added, deleted].map((id) => [id, {
    date: "2026-11-30", merchant: "Sample merchant", amountMinor: 5000,
  }]));
  const overrides = readReimbursementOverrides([
    reimbursementTabDefinition.headers,
    [existing, 3000, 2500, "saved-existing"],
    [added, 2000, 0, "saved-added"],
    [deleted, 1500, 500, "saved-deleted"],
    [unverified, 1500, 0, "saved-unverified"],
  ]);
  const result = readReimbursements([
    [REIMBURSEMENT_HEADERS, [existing, 46356, "Sample merchant", 50, 35, 20, 15, 15, 30, "Partial"],
      [deleted, 46356, "Deleted charge", 50, 15, 5, 10, 35, 45, "Partial"]],
    [SPLIT_HEADERS, [existing, 35], [deleted, 10]],
  ], { overrides, verifiedCharges, isDeleted: (id) => id === deleted });

  assert.equal(result.charges.length, 2);
  assert.deepEqual(result.charges.map(({ transactionId, expected, received, owed, net, manuallyTracked }) =>
    ({ transactionId, expected, received, owed, net, manuallyTracked })), [
    { transactionId: existing, expected: 3000, received: 2500, owed: 500, net: 2500, manuallyTracked: true },
    { transactionId: added, expected: 2000, received: 0, owed: 2000, net: 5000, manuallyTracked: true },
  ]);
  assert.deepEqual(result.totals, { received: 2500, owed: 2500 });
  assert.deepEqual(result.splits.map(({ transactionId }) => transactionId), [existing]);
});

test("cleared manual tracking recovers the workbook balance and keeps its revision", () => {
  const id = "abc123abc123";
  const overrides = readReimbursementOverrides([
    reimbursementTabDefinition.headers,
    [id, "", 0, "cleared-revision"],
  ]);
  assert.equal(overrides.get(id)?.revision, "cleared-revision");
  const { charges } = readReimbursements([
    [REIMBURSEMENT_HEADERS, [id, 46356, "Sample merchant", 50, 35, 20, 15, 15, 30, "Partial"]],
    [SPLIT_HEADERS],
  ], {
    overrides, isDeleted: () => false,
    verifiedCharges: new Map([[id, { date: "2026-11-30", merchant: "Sample merchant", amountMinor: 5000 }]]),
  });
  assert.equal(charges[0].received, 2000);
  assert.equal(charges[0].manuallyTracked, false);
});

test("keeps legacy balances and splits readable without normalized transactions", () => {
  const id = "abc123abc123";
  const allocations = [SPLIT_HEADERS, [id, 30, "Dining", "Restaurants"]];
  const balances = [REIMBURSEMENT_HEADERS, [id, 46356, "Sample", 50, 30, 10, 18, 20, 39, "Partial"]];
  const view = {
    overrides: readReimbursementOverrides([reimbursementTabDefinition.headers, [id, "", 0, "cleared-revision"]]),
    verifiedCharges: undefined,
    isDeleted: () => false,
  };
  const result = readReimbursements([balances, allocations], view);
  assert.equal(result.charges[0].transactionKey, undefined);
  assert.equal(result.charges[0].net, 3900);
  assert.deepEqual(result.totals, { received: 1000, owed: 1800 });
  assert.equal(result.splits[0].amount, 3000);
  assert.throws(() => readReimbursements([balances, allocations], {
    ...view, overrides: readReimbursementOverrides([reimbursementTabDefinition.headers, [id, 1000, 0, "saved-revision"]]),
  }), /require verified charges/);
});

test("keeps verified metadata and unique transaction keys after blank workbook rows", () => {
  const [linked, manual] = ["abc123abc123", "abc123abc124"];
  const canonical = { date: "2026-11-30", merchant: "Sample merchant", amountMinor: 5000,
    timeEt: "16:32:00", category: "Dining", subcategory: "Restaurants" };
  const { charges } = readReimbursements([
    [REIMBURSEMENT_HEADERS, [], [], [linked, 46356, "Workbook merchant", 50, 30, 10, 17, 20, 38, "Partial"]],
    [SPLIT_HEADERS],
  ], {
    verifiedCharges: new Map([[linked, canonical], [manual, canonical]]),
    overrides: readReimbursementOverrides([reimbursementTabDefinition.headers, [manual, 2000, 1000, "manual-revision"]]),
    isDeleted: () => false,
  });
  assert.deepEqual(charges.map(({ key }) => key), [`workbook:${linked}`, `manual:${manual}`]);
  assert.deepEqual(charges.map(({ transactionKey, timeEt, category, subcategory }) => ({
    transactionKey, timeEt, category, subcategory,
  })), [linked, manual].map((id) => ({
    transactionKey: `email-${id}`, timeEt: canonical.timeEt, category: canonical.category, subcategory: canonical.subcategory,
  })));
});

test("suppresses duplicate, mismatched and malformed links and excludes their values from totals", () => {
  const [duplicate, mismatch, invalid, stale] = ["abc123abc123", "abc123abc124", "abc123abc125", "abc123abc126"];
  const canonical = { date: "2026-11-30", merchant: "Sample merchant", amountMinor: 3000 };
  const { charges, totals } = readReimbursements([
    [REIMBURSEMENT_HEADERS, [duplicate, 46356, "Duplicate", 30, 10, 5], [duplicate, 46356, "Duplicate", 30, 10, 5],
      [mismatch, 46356, "Mismatch", 40, 10, 5], [invalid, 46356, "Invalid", 30, 10, "#REF!"],
      [stale, 46356, "Stale", 30, 20, 10, 8, 10, 19, "Partial"]],
    [SPLIT_HEADERS],
  ], {
    verifiedCharges: new Map([duplicate, mismatch, invalid, stale].map((id) => [id, canonical])),
    overrides: readReimbursementOverrides([reimbursementTabDefinition.headers, [stale, 3500, 500, "stale-revision"],
      [duplicate, 2000, 500, "duplicate-revision"]]),
    isDeleted: () => false,
  });
  assert.equal(charges.length, 4);
  for (const id of [duplicate, mismatch, invalid]) {
    const charge = charges.find(({ transactionId }) => transactionId === id);
    assert.equal(charge?.issue, "workbook");
    assert.equal(charge?.transactionKey, undefined);
    assert.equal(charge?.received, null);
  }
  const fallback = charges.find(({ transactionId }) => transactionId === stale);
  assert.equal(fallback?.issue, "manual");
  assert.equal(fallback?.transactionKey, `email-${stale}`);
  assert.equal(fallback?.net, 1900);
  assert.deepEqual(totals, { received: 1000, owed: 800 });
});

test("rejects noninteger, formula and duplicated reimbursement inputs", () => {
  const id = "abc123abc123";
  const headers = reimbursementTabDefinition.headers;
  for (const row of [[id, 1.5, 0, "rev"], [id, "=1+2", 0, "rev"], [id, "", 100, "rev"]]) {
    assert.throws(() => readReimbursementOverrides([headers, row]), /Invalid or duplicate reimbursement override/);
  }
  assert.throws(() => readReimbursementOverrides([headers, [id, 200, 0, "prev"], [id, 300, 0, "rev"]]));
});
