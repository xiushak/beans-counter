import assert from "node:assert/strict";
import test from "node:test";
import { parseWorkbookEdit } from "../workbook/schema";
import { allocationRequests } from "./receipt-allocations";
import { receiptUsage } from "./reimbursement-credits";
import {
  allocationHeader, allocationMarker, allocationTab, creditHeader,
  planReimbursementChange, readReimbursementOverrides, reimbursementTabDefinition,
  sharesFor, transactionReimbursement, type ReimbursementEditPayload,
} from "./reimbursement-data";

const charge = "112233445566", other = "223344556677";
const card = "334455667788", venmo = "venmo-" + "a".repeat(43), bank = "bank-" + "b".repeat(43);
const revision = "01234567-89ab-4cde-8abc-0123456789ab";
const headers = [...reimbursementTabDefinition.headers, creditHeader, allocationHeader];
const tracker = [
  headers,
  [charge, 10000, 7500, revision, allocationMarker, 7000],
  [other, 5000, 5000, revision, allocationMarker, 5000],
];
const rows = [
  allocationTab.headers,
  [charge, venmo, 3000, revision],
  [other, venmo, 5000, revision],
  [charge, bank, 4000, revision],
];
const previous = [{ creditId: venmo, cents: 3000 }, { creditId: bank, cents: 4000 }];
const claims = [
  { ...previous[0], total: 8000, available: 3000 },
  { ...previous[1], total: 6000, available: 6000 },
];
const payload: ReimbursementEditPayload = {
  transactionId: charge, expectedRevision: revision,
  expectedBalance: { originalMinor: 12000, receivedMinor: 7500, expectedMinor: 10000 },
  expectedLinkedBalance: null, expectedMinor: 10000, receivedMinor: 7500, previous, allocations: claims,
};

test("two receipts on one purchase, a shared receipt and a manual payment reconcile independently", () => {
  const overrides = readReimbursementOverrides(tracker, rows);
  const entry = overrides.get(charge)!;
  assert.deepEqual(sharesFor(entry), previous);
  assert.equal(receiptUsage(overrides).get(venmo), 8000);
  assert.equal(receiptUsage(overrides, charge).get(venmo), 5000);
  assert.equal(receiptUsage(overrides, charge).get(bank), undefined);
  const detail = transactionReimbursement(charge, 12000, [], entry, true);
  assert.equal(detail.owedMinor, 2500);
  assert.equal(detail.receivedMinor! - detail.allocations.reduce((sum,s) => sum + s.cents, 0), 500);
  const unlink = { ...payload, allocations: [claims[1]], receivedMinor: 4500 };
  assert.equal(planReimbursementChange(12000, [], entry, unlink).after?.receivedMinor, 4500);
  assert.equal(planReimbursementChange(12000, [], entry, { ...unlink, previous: [] }).status, 409);
  assert.equal(planReimbursementChange(12000, [], entry, { ...unlink, previous: undefined, creditId: null }).status, 409);
  assert.equal(planReimbursementChange(12000, [], entry, { ...payload, receivedMinor: 12001 }).status, 422);
});

test("duplicate claims, mixed formats, fractional cents, overages and stale table rows fail closed", () => {
  const parse = (changes: object) => parseWorkbookEdit({ type: "transaction.reimbursement.set", requestId: revision,
    payload: { ...payload, ...changes } });
  assert.ok(parse({}));
  for (const change of [
    { creditId: card }, { previous: undefined }, { previous: [previous[0],previous[0]] },
    { allocations: [claims[0], claims[0]] }, { receivedMinor: 6999 },
    { allocations: [{ ...claims[0], cents: 3001 }] }, { allocations: [{ ...claims[0], cents: 2999.5 }] },
  ]) assert.equal(parse(change), null);
  for (const invalid of [
    undefined, rows.slice(0,3), [...rows, rows[1]], [...rows,[card,bank,100,revision]],
    [...rows.slice(0,3),[charge,bank,4000,"stale"]], [...rows.slice(0,3),[charge,bank,4001,revision]],
  ]) assert.throws(() => readReimbursementOverrides(tracker, invalid));
});

test("whole legacy links cannot be reused and partial legacy links contribute to usage", () => {
  const legacy = [card, 5000, 500, revision, bank];
  assert.throws(() => readReimbursementOverrides([...tracker, legacy], rows));
  const overrides = readReimbursementOverrides([...tracker, [...legacy, 250]], rows);
  assert.equal(receiptUsage(overrides).get(bank),4250);
});

test("batch updates reuse only the owner's rows, release removed shares and respect capacity", () => {
  const tab = { sheetId: 1, title: allocationTab.title, gridProperties: { rowCount: 5001, columnCount: 4 } };
  const initial = allocationRequests([], undefined, charge, revision, previous);
  assert.ok(initial[0].addSheet);
  assert.equal(initial.length, 4);
  const writes = allocationRequests([tab],rows,charge,revision,[previous[1]]);
  const changes = writes.map(request => request.updateCells as { start: {rowIndex: number}; rows: {values: object[]}[] });
  assert.deepEqual(changes.map(c=>c.start.rowIndex),[1,3]);
  assert.deepEqual(changes[1].rows[0].values,[{},{},{},{}]);
  const full = [allocationTab.headers, ...Array(5000).fill(rows[2])];
  assert.throws(() => allocationRequests([tab],full,charge,revision,previous),/full/);
});
