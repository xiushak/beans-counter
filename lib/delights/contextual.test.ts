import assert from "node:assert/strict";
import test from "node:test";
import { categoryDelightForEdit, createReceiptTracker } from "./contextual/receipts";
import type { WorkbookEdit } from "../workbook/schema";
import { motionAllowed } from "./shared/motion";

test("confirmed delight receipts are deduplicated and bounded", () => {
  const accept = createReceiptTracker(2);
  assert.equal(accept("a"), true);
  assert.equal(accept("a"), false);
  assert.equal(accept("b"), true);
  assert.equal(accept("c"), true);
  assert.equal(accept("c"), false);
  assert.equal(accept("a"), true);
});

test("animated delights respect visibility and reduced motion", () => {
  assert.equal(motionAllowed(false, false), true);
  assert.equal(motionAllowed(false, true), false);
  assert.equal(motionAllowed(true, false), false);
  assert.equal(motionAllowed(true, true), false);
});

const requestId = "synthetic-receipt";
const receipt = { id: requestId };
const selection = { category: "Shopping", subcategory: "Clothing" };
const rule = { row: 7, merchant: "Fixture merchant", ...selection, enabled: true };

test("confirmed one-off categorization and recategorization share the sorting box", () => {
  const edit = { type: "transaction.category.set", requestId,
    payload: { transactionId: "fixture", expectedRevision: "1", ...selection } } as const;
  assert.deepEqual(categoryDelightForEdit(edit, receipt), { kind: "category", id: requestId, ...selection, source: "transaction" });
  assert.deepEqual(categoryDelightForEdit({ ...edit, payload: { ...edit.payload, category: "", subcategory: "" } }, receipt),
    { kind: "category", id: requestId, category: "", subcategory: "", source: "transaction" });
  assert.equal(categoryDelightForEdit(edit, { id: "unconfirmed" }), undefined);
});

test("rule creation and editing show the saved destination, even for a disabled rule", () => {
  const add: WorkbookEdit = { type: "merchant.rule.add", requestId, payload: { merchant: rule.merchant, ...selection } };
  const replacement = { merchant: rule.merchant, category: "Travel", subcategory: "Hotels", enabled: false };
  const update: WorkbookEdit = { type: "merchant.rule.update", requestId, payload: { expected: rule, replacement } };
  assert.deepEqual(categoryDelightForEdit(add, receipt), { kind: "category", id: requestId, ...selection, source: "rule" });
  assert.deepEqual(categoryDelightForEdit(update, receipt),
    { kind: "category", id: requestId, category: "Travel", subcategory: "Hotels", source: "rule" });
});

test("category creation, deleting a rule, and unrelated corrections do not sort a transaction", () => {
  const unrelated: WorkbookEdit[] = [
    { type: "category.add", requestId, payload: { name: "Fixture", parent: "" } },
    { type: "merchant.rule.delete", requestId, payload: { expected: rule } },
    { type: "transaction.correct", requestId, payload: { sheet: "Fixture", recordId: "1", identity: "1", changes: { memo: "note" }, expected: { memo: "" } } },
  ];
  for (const edit of unrelated) assert.equal(categoryDelightForEdit(edit, receipt), undefined);
});
