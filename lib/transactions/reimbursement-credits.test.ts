import assert from "node:assert/strict";
import test from "node:test";
import { indexTransactionsById, parseTransactions, TRANSACTION_HEADER } from "./data";
import { availableCredits } from "./reimbursement-credits";

const purchase = "abcd1234abcd";
const credit = "123456789abc";
const partial = "123456789abd";
const canonical = (id: string, amount: number) => [
  amount > 0 ? 46000 : 46001, "", "Test card", "", "Shop", amount > 0 ? "Charge" : "Credit", amount,
  amount > 0 ? "Posted" : "Pending credit", "", "", "", id, "", `https://mail.google.com/mail/u/0/#all/${id}`,
];
const index = indexTransactionsById(parseTransactions([
  TRANSACTION_HEADER, canonical(purchase, 10), canonical(credit, -6), canonical(partial, -4),
]));
const deletions = { prepared: true, rows: new Map() };

test("large receipts are available in parts and legacy links reserve the full receipt", () => {
  const overrides = new Map([[purchase, { row: 2, revision: "rev", creditId: partial, expectedMinor: 400, receivedMinor: 400 }]]);
  assert.deepEqual(availableCredits(index, deletions, overrides, purchase, 500).map(c => c.id), [credit, partial]);
  assert.deepEqual(availableCredits(index, deletions, overrides, "abcdef123456", 500), []);
  const deleted = { prepared: true, rows: new Map([[partial, { row: 2, revision: "rev", deleted: true }]]) };
  assert.deepEqual(availableCredits(index, deleted, overrides, purchase, 500).map(c => c.id), [credit]);
  assert.deepEqual(availableCredits(new Map(index).set(partial, null), deletions, overrides, purchase, 500).map(c => c.id), [credit]);
});

import { receiptMatches, receiptUsage } from "./reimbursement-credits";
import { readReimbursementOverrides, reimbursementTabDefinition, creditHeader, allocationHeader } from "./reimbursement-data";

test("two charges share one receipt, manual cents remain separate and a stale claim fails", () => {
  const other = "123456abcdef";
  const header = [...reimbursementTabDefinition.headers, creditHeader, allocationHeader];
  const first = [other, 500, 350, "revision", credit, 300];
  const second = [purchase, 500, 300, "revision2", credit, 300];
  const tracker = readReimbursementOverrides([header, first, second]);
  assert.equal(receiptUsage(tracker).get(credit),600);
  assert.equal(tracker.get(other)?.receivedMinor,350);
  const options = availableCredits(index,deletions,tracker,purchase,500);
  assert.ok(receiptMatches(options,credit,350,{cents:300,available:300,total:600}));
  assert.ok(!receiptMatches(options,credit,301,{cents:301,available:300,total:600}));
  assert.ok(!receiptMatches(options,credit,300,{cents:300,available:600,total:600}));
  assert.throws(()=>readReimbursementOverrides([header,first,[...second.slice(0,5),301]]));
  tracker.delete(other);
  assert.equal(receiptUsage(tracker).get(credit),300);
});

import { reservedRefunds } from "./reimbursement-credits";
import { refundHeaders } from "./refund-links";

test("linked refunds cannot also be used as receipts and unlinking releases them", () => {
  const choices = (rows: unknown[][]) => availableCredits(index, deletions, new Map(), purchase, 1000, [],
    reservedRefunds(rows)).map(c => c.id);
  for (const confidence of ["High confidence", "Likely"]) {
    assert.deepEqual(choices([[...refundHeaders], [credit,purchase,46001,"Shop",6,46000,10,confidence]]),[partial]);
  }
  assert.deepEqual(choices([[...refundHeaders], [credit,"",46001,"Shop",6,"","","Unmatched"]]),[credit,partial]);
  assert.deepEqual(choices([["bad header"]]),[]);
});
