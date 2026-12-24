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

test("only unique, active credits within the charge and free for this purchase can be linked", () => {
  const overrides = new Map([[purchase, { row: 2, revision: "rev", creditId: partial, expectedMinor: 400, receivedMinor: 400 }]]);
  assert.deepEqual(availableCredits(index, deletions, overrides, purchase, 500).map(c => c.id), [partial]);
  assert.deepEqual(availableCredits(index, deletions, overrides, "abcdef123456", 500), []);
  const deleted = { prepared: true, rows: new Map([[partial, { row: 2, revision: "rev", deleted: true }]]) };
  assert.deepEqual(availableCredits(index, deleted, overrides, purchase, 500), []);
  assert.deepEqual(availableCredits(new Map(index).set(partial, null), deletions, overrides, purchase, 500), []);
});
