import assert from "node:assert/strict";
import test from "node:test";
import { buildReviewQueue, reviewHeader } from "../review/queue";
import { attachReviewTransactions } from "../review/transactions";
import { indexTransactionsById, parseTransactions, TRANSACTION_HEADER } from "./data";
import { indexRefundLinks, refundHeaders } from "./refund-links";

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
const match = [credit, purchase, 46001, "Shop", 6, 46000, 10, "Likely"];
const deletions = { prepared: true, rows: new Map() };

test("pending credits link both ways, retaining confidence and multiple partial refunds", () => {
  const links = indexRefundLinks([refundHeaders, match,
    [partial, purchase, 46001, "Shop", 4, 46000, 10, "High confidence"]], index, deletions);
  const original = links.get(credit)?.[0];
  assert.ok(original && original.confidence === "Likely");
  assert.equal(original.transaction.key, index.get(purchase)?.summary.key);
  assert.deepEqual(links.get(purchase)?.map(item => item.confidence), ["Likely", "High confidence"]);
  const queue = buildReviewQueue([reviewHeader,
    [46001, "Shop", -6, "Pending credit", "Pending refund", credit]], [], "sheets");
  const [item] = attachReviewTransactions(queue.items, index, deletions, links);
  assert.deepEqual(item.refundLinks, [original]);
  assert.equal(attachReviewTransactions([{ ...item, refundLinks: undefined, amountMinor: -1 }], index, deletions, links)[0].refundLinks, undefined);
});

test("an explicit unmatched refund carries no purchase link", () => {
  const row = [credit, "", 46001, "Shop", 6, "", "", "Unmatched"];
  const links = indexRefundLinks([refundHeaders, row], index, deletions);
  assert.deepEqual(links.get(credit), [{ confidence: "Unmatched" }]);
  assert.equal(links.size, 1);
});

test("optional, malformed, duplicated, stale or deleted evidence cannot create a link", () => {
  for (const rows of [[], [["unexpected"], match], [refundHeaders, match, match],
    ...[partial, credit, 46002, "Other", 3, 46001, 9, "Other"].map((value, i) =>
      [refundHeaders, match.map((cell, j) => j === i ? value : cell)])]) {
    assert.equal(indexRefundLinks(rows, index, deletions).size, 0);
  }
  for (const id of [purchase, credit]) {
    const hidden = { prepared: true, rows: new Map([[id, { row: 2, deleted: true, revision: "example" }]]) };
    assert.equal(indexRefundLinks([refundHeaders, match], index, hidden).size, 0);
    assert.equal(indexRefundLinks([refundHeaders, match], new Map(index).set(id, null), deletions).size, 0);
  }
});
