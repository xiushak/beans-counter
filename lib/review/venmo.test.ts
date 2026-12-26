import assert from "node:assert/strict";
import test from "node:test";
import { parseWorkbookEdit } from "../workbook/schema";
import { venmoHeaders, venmoQueue } from "./venmo";

const row = [46000, "Paid", "Example", 12.34, "Lunch", "", "", "", "Review", "", "", "",
  "1234567890123456789", "https://mail.google.com/mail/u/0/#all/1234567890123456"];
const queue = (...rows: unknown[][]) => venmoQueue([venmoHeaders, ...rows], [["Dining Out"]], new Map(),
  { prepared: true, rows: new Map() });

test("newest Venmo review first, stable literal IDs and revision conflicts", () => {
  const later = [...row];
  later[0] = 46001; later[12] = "1234567890123456790"; later[13] += "1";
  const resolved = [...row]; resolved[8] = "Spending";
  assert.equal(queue(resolved).items.length, 0);
  const items = queue(row, later).items;
  assert.equal(items[0].row, 8);
  assert.equal(items[1].id, row[12]);
  assert.equal(items[1].amount, 1234);
  later[4] = "Changed";
  assert.notEqual(queue(later).items[0].revision, items[0].revision);
  assert.ok(queue(row, row).items.every(item => !item.id));
  assert.throws(() => venmoQueue([], [], new Map(), { prepared: true, rows: new Map() }));
});

test("treatment-specific decisions require a real category or verified charge ID", () => {
  const item = queue(row).items[0];
  const parse = (treatment: string, category = "", charge = "") => parseWorkbookEdit({
    requestId: "01234567-89ab-4cde-8abc-0123456789ab", type: "venmo.resolve",
    payload: { id: item.id, revision: item.revision, treatment, category, charge },
  });
  assert.ok(parse("Spending", "Dining Out"));
  assert.ok(parse("Reimbursement", "", "1234567890abcdef"));
  assert.ok(parse("Transfer"));
  assert.equal(parse("Spending"), null);
  assert.equal(parse("Reimbursement", "", "bad"), null);
  assert.equal(parse("Transfer", "Dining Out"), null);
  assert.equal(parse("Review"), null);
});

test("Venmo spending retains its subcategory and other treatments reject one", () => {
  const item = queue(row).items[0];
  const parse = (treatment: string, category: string) => parseWorkbookEdit({
    requestId: "01234567-89ab-4cde-8abc-0123456789ab", type: "venmo.resolve",
    payload: { id: item.id, revision: item.revision, treatment, category, subcategory: "Coffee", charge: "" },
  });
  const decision = parse("Spending", "Dining Out");
  assert.ok(decision?.type === "venmo.resolve");
  assert.equal(decision.payload.subcategory, "Coffee");
  assert.equal(parse("Transfer", ""), null);
});
