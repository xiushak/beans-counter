import assert from "node:assert/strict";
import test from "node:test";
import { isIsoDay } from "../reports/date-filters";
import { parseChartConfigs, parseWorkbookEdit } from "./schema";

const requestId = "d3f05b82-f037-488a-aaa0-1a5258d1cc68";
const recordId = "ca98a220-67d8-4940-8d31-90abfda8a048";

test("corrections require the expected values for the fields being changed", () => {
  const payload = { sheet: "2026-11", recordId, identity: "a".repeat(43), changes: { memo: "Test" }, expected: { memo: "" } };
  assert.deepEqual(parseWorkbookEdit({ requestId, type: "transaction.correct", payload })?.payload, payload);
  assert.equal(parseWorkbookEdit({ requestId, type: "transaction.correct", payload: { ...payload, identity: undefined } }), null);
  assert.equal(parseWorkbookEdit({ requestId, type: "transaction.correct", payload: { ...payload, expected: {} } }), null);
  assert.equal(parseWorkbookEdit({ requestId, type: "transaction.correct", payload: { ...payload, recordId: "2026-11:22" } }), null);
  assert.equal(parseWorkbookEdit({
    requestId, type: "transaction.correct", payload: { ...payload, changes: { amount: 100 }, expected: { amount: 200 } },
  }), null);
});

test("review decisions bind to an expected item and require proposed edit notes", () => {
  const payload = {
    transactionId: "fixture01", expected: { dateSerial: 46335, merchant: "Example", amountMinor: -250,
      alertStatus: "", reason: "Uncategorized" }, decision: "edit", note: "Propose a category",
  };
  assert.ok(parseWorkbookEdit({ requestId, type: "review.decide", payload }));
  assert.equal(parseWorkbookEdit({ requestId, type: "review.decide", payload: { ...payload, note: " " } }), null);
  assert.equal(parseWorkbookEdit({ requestId, type: "review.decide", payload: { ...payload, transactionId: "2026-11:22" } }), null);
});

test("chart settings validate dates, unique IDs and category metrics", () => {
  const chart = { id: recordId, title: " Spending ", metric: "net", period: "week",
    start: "2024-02-29", end: "2024-03-31", kind: "line", category: " Dining " };
  assert.equal(isIsoDay("2026-02-29"), false);
  assert.deepEqual(parseChartConfigs([chart]), [{ ...chart, title: "Spending", category: "Dining" }]);
  assert.equal(parseChartConfigs([chart, chart]), null);
  assert.equal(parseChartConfigs([{ ...chart, metric: "gross" }]), null);
  assert.equal(parseChartConfigs([{ ...chart, end: "2024-02-28" }]), null);
  assert.deepEqual(parseChartConfigs([{ ...chart, card: "Sample card" }]),
    [{ ...chart, title: "Spending", category: "Dining", card: "Sample card" }]);
  assert.equal(parseChartConfigs([{ ...chart, card: " " }]), null);
});

test("the web app does not submit background jobs", () => {
  assert.equal(parseWorkbookEdit({ requestId, type: "sync.both", payload: {} }), null);
});

test("merchant rules accept only a merchant, category and optional subcategory text", () => {
  const payload = { merchant: " Example shop ", category: "Shopping", subcategory: "" };
  const edit = { requestId, type: "merchant.rule.add", payload };
  assert.deepEqual(parseWorkbookEdit(edit)?.payload, { ...payload, merchant: "Example shop" });
  assert.equal(parseWorkbookEdit({ ...edit, payload: { ...payload, merchant: " " } }), null);
  assert.equal(parseWorkbookEdit({ ...edit, payload: { ...payload, enabled: false } }), null);
});
