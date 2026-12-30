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

import { refundEditor, refundMutation } from "./refund-edit";
import { pendingRefunds } from "../review/transactions";

test("owner matches from either side use current evidence and cap cumulative credits", () => {
  const rows = [[...refundHeaders, "Evidence / notes", "Refund source", "Purchase source"], match];
  const other = "ab123456abcd";
  const make = (value:number) => indexTransactionsById(parseTransactions([TRANSACTION_HEADER,
    canonical(purchase,10),canonical(credit,-6),canonical(partial,value),canonical(other,15)]
    .map((r,i)=>i?r.map((v,j)=>j===3?"1234":v):r)));
  const ledger = make(-4);
  const editor = refundEditor(purchase,rows,ledger,deletions)!;
  const edit = { id:purchase, refund:partial, purchase, revision:editor.revision };
  assert.equal(refundMutation(1,rows,ledger,deletions,edit).requests.length,3);
  assert.throws(()=>refundMutation(1,rows,make(-4.01),deletions,edit),/changed/);
  assert.throws(()=>refundMutation(1,rows,make(-4.01),deletions,
    {...edit,revision:refundEditor(purchase,rows,make(-4.01),deletions)!.revision}),/remaining/);
  for(const id of [credit,purchase]) for(const target of [purchase,other,""]) {
    const plan=refundMutation(1,rows,ledger,deletions,{...edit,id,refund:credit,purchase:target});
    assert.equal(JSON.parse(plan.audit[2])[1],target);
    assert.equal(ledger.get(credit)?.summary.status,"Pending credit");
  }
  assert.equal(pendingRefunds([],ledger,indexRefundLinks(rows,ledger,deletions)).length,1);
  assert.throws(()=>refundMutation(1,[...rows,match],ledger,deletions,edit),/changed/);
});

test("legacy and shared reimbursement credits are reserved even on a partial claim", async () => {
  const { claimedCredits } = await import("./refund-edit");
  assert.deepEqual(claimedCredits([{creditId: credit}, {allocations: [{creditId: partial}]}]),
    new Set([credit, partial]));
});

test("reject reversed charges, allow unlink, and reuse only completely empty evidence rows", () => {
  const headers = [...refundHeaders, "Evidence / notes", "Refund source", "Purchase source"];
  const rows = [headers, ["", "", "", "", "", "", "", "", "reserved"], [], match];
  const ledger = indexTransactionsById(parseTransactions([TRANSACTION_HEADER,
    ...[canonical(purchase,10), canonical(credit,-6), canonical(partial,-4)]
      .map(row => row.map((v,i) => i === 3 ? "1234" : v))]));
  const edit = { id: purchase, refund: partial, purchase, revision: refundEditor(purchase,rows,ledger,deletions)!.revision };
  const request = refundMutation(1,rows,ledger,deletions,edit).requests[0];
  assert.equal((request.updateCells as {start:{rowIndex:number}}).start.rowIndex,2);
  ledger.get(purchase)!.summary.status = "Reversed";
  edit.revision = refundEditor(purchase,rows,ledger,deletions)!.revision;
  assert.throws(() => refundMutation(1,rows,ledger,deletions,edit), /status/);
  assert.ok(refundMutation(1,rows,ledger,deletions,{...edit,refund:credit,purchase:""}));
});

test("pre-existing cross-card, pre-purchase and over-allocated refunds have no trusted links", () => {
  const ledger = (card: string, ending: string, day: number, second = -4) => {
    const rows = [canonical(purchase,10), canonical(credit,-6), canonical(partial,second)];
    rows[0][2] = card;
    rows[0][3] = ending;
    rows[0][0] = day;
    return indexTransactionsById(parseTransactions([TRANSACTION_HEADER, ...rows]));
  };
  for (const index of [ledger("Other", "", 46000), ledger("Test card", "9988", 46000)]) {
    assert.equal(indexRefundLinks([refundHeaders, match], index, deletions).size, 0);
  }
  const late = [...match];
  late[5] = 46002;
  assert.equal(indexRefundLinks([refundHeaders, late], ledger("Test card","",46002), deletions).size, 0);
  const over = [partial, purchase, 46001, "Shop", 4.01, 46000, 10, "Likely"];
  assert.equal(indexRefundLinks([refundHeaders, match, over], ledger("Test card","",46000,-4.01), deletions).size, 0);
});
