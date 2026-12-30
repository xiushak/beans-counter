import test from "node:test";
import assert from "node:assert/strict";
import { parseWorkbookEdit, type WorkbookEdit } from "../workbook/schema";
import { transactionReimbursement } from "../transactions/reimbursement-data";
import type { TransactionDetail } from "../transactions/types";
import { categoryChange, detailChange, proposalChange, sameSelection, saveBatch, venmoChange } from "./bulk";
import { ruleImpact, type CategoryRow } from "./category-preview";
import type { VenmoQueue } from "./venmo";

const row: CategoryRow = {
  key: "shop", date: "2026-12-15", amountMinor: 3000, merchant: " Sample   Store ", card: "Sample",
  category: "Shopping", subcategory: "Clothing", identity: { transactionId: "0123456789ab", revision: "" }, split: false,
};
const choice = { category: "Gifts", subcategory: "" };

test("merchant preview uses exact normalized names and isolates overrides, splits and uncertain identities", () => {
  const rule = { merchant: "sample store", ...choice, enabled: true };
  const result = ruleImpact([row, { ...row, merchant: "Sample Store 2" }, { ...row, protected: true },
    { ...row, identity: undefined }, { ...row, split: true }], undefined, rule);
  assert.equal(result.length, 4);
  assert.equal(result[0].current, "Shopping / Clothing");
  assert.equal(result[0].result, "Gifts");
  assert.deepEqual(result.map(m => m.changes), [true, false, false, true]);
  assert.ok(result[3].row.split);
  assert.deepEqual(ruleImpact([row], undefined, { ...rule, enabled: false }), []);
  const old = { ...rule, row: 7 };
  assert.equal(ruleImpact([row], old)[0].result, "Workbook fallback");
  const renamed = ruleImpact([row, { ...row, merchant: "New" }], old, { ...rule, merchant: "new" });
  assert.deepEqual(renamed.map(m => m.result), ["Workbook fallback", "Gifts"]);
});

test("bulk categories skip missing references, assigned overrides and split rows", () => {
  assert.ok(parseWorkbookEdit(categoryChange(row, choice).edit));
  for (const tx of [undefined, { ...row, identity: undefined }, { ...row, split: true }, { ...row, ...choice, protected: true }]) {
    assert.equal(categoryChange(tx, choice).edit, undefined);
  }
});

test("bulk reimbursement accepts new eligible charges only and tags require a direct editor", () => {
  const reimbursement = transactionReimbursement("0123456789ab", 3000, [], undefined, true);
  const tx: TransactionDetail = { ...row, type: "Charge", sources: [], reimbursement };
  assert.ok(parseWorkbookEdit(detailChange(tx, "reimbursement", "").edit));
  assert.equal(detailChange({ ...tx, reimbursement: { ...reimbursement, source: "manual" } }, "reimbursement", "").edit, undefined);
  assert.equal(detailChange({ ...tx, type: "Credit" }, "reimbursement", "").edit, undefined);
  assert.equal(detailChange(tx, "tags", "trip").edit, undefined);
  const editor = { recordId: crypto.randomUUID(), sheet: "2026-12", edited: false, identity: "a".repeat(43),
    fields: { memo: "", tags: "old", category: "", subcategory: "" } };
  const edit = detailChange({ ...tx, editor }, "tags", "trip").edit;
  assert.ok(parseWorkbookEdit(edit));
  assert.equal(detailChange({ ...tx, editor: { ...editor, memoKey: "key" } }, "tags", "trip").edit, undefined);
  assert.equal(sameSelection(tx, { ...tx, amountMinor: 9000 }), false);
});

test("review proposals guard refund matches and require a previous decision snapshot", () => {
  const item = { ...row, transactionId: "0123456789ab", reason: "Uncategorized", alertStatus: "Posted", dateSerial: 46001,
    canPropose: true, latestDecisionOperationId: "" };
  assert.ok(parseWorkbookEdit(proposalChange(item, "approve", "").edit));
  assert.equal(proposalChange({ ...item, refundReview: true }, "approve", "").edit, undefined);
  assert.equal(proposalChange({ ...item, latestDecisionOperationId: undefined }, "dismiss", "").edit, undefined);
  assert.equal(proposalChange(item, "edit", "").edit, undefined);
});

test("Venmo bulk resolution excludes partial receipts and incompatible directions", () => {
  const item: VenmoQueue["items"][number] = { id: "123456789012", revision: "a".repeat(64), direction: "Paid", row: 7,
    name: "Example", date: row.date, amount: 7000, memo: "", suggested: "", email: undefined };
  assert.ok(parseWorkbookEdit(venmoChange(item, "Spending", choice).edit));
  assert.equal(venmoChange(item, "Other receipt", choice).edit, undefined);
  const received = { ...item, direction: "Received" };
  assert.ok(parseWorkbookEdit(venmoChange(received, "Other receipt", choice).edit));
  assert.equal(venmoChange(received, "Spending", choice).edit, undefined);
  assert.equal(venmoChange({ ...received, remaining: 2000 }, "Transfer", choice).edit, undefined);
});

test("failed batch stops immediately, retry preserves original IDs and skips confirmed saves", async () => {
  const edits = [1, 2, 3].map(i => categoryChange({ ...row, identity: { transactionId: "0123456789a" + i, revision: "" } }, choice).edit!);
  const sent: WorkbookEdit[] = [];
  let offset = 0;
  const save = async (edit: WorkbookEdit) => {
    sent.push(edit);
    if (sent.length === 2) throw Error("Lost response");
  };
  const run = () => saveBatch(edits, offset, save, n => { offset = n; });
  await assert.rejects(run, /Lost response/);
  assert.equal(offset, 1);
  await run();
  assert.equal(offset, 3);
  assert.deepEqual(sent, [edits[0], edits[1], edits[1], edits[2]]);
});
