import assert from "node:assert/strict";
import test from "node:test";
import { isIsoDay } from "../reports/date-filters";
import { MAX_CATEGORY_LENGTH } from "../transactions/types";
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

test("corrections reject trimmed spreadsheet errors only in changed values", () => {
  const payload = { sheet: "2026-11", recordId, identity: "a".repeat(43) };
  const edit = { requestId, type: "transaction.correct", payload };
  const errors = ["#REF!", "#N/A", "#DIV/0!", "#VALUE!", "#NAME?", "#NUM!", "#NULL!", "#ERROR!"];
  for (const field of ["memo", "category", "subcategory", "tags"]) {
    for (const token of errors) {
      assert.equal(parseWorkbookEdit({
        ...edit, payload: { ...payload, changes: { [field]: ` \t${token}\n ` }, expected: { [field]: "" } },
      }), null);
    }
  }
  const repairing = {
    ...payload, changes: { memo: " Mentions #N/A here ", category: "類".repeat(MAX_CATEGORY_LENGTH) },
    expected: { memo: " \t#N/A ", category: " #VALUE! " },
  };
  assert.deepEqual(parseWorkbookEdit({ ...edit, payload: repairing })?.payload, repairing);
});

test("review decisions bind to an expected item and require proposed edit notes", () => {
  const payload = {
    transactionId: "fixture01", expected: { dateSerial: 46335, merchant: "Example", amountMinor: -250,
      alertStatus: "", reason: "Uncategorized" }, expectedLatestOperationId: "", decision: "edit", note: "Propose a category",
  };
  const edit = { requestId, type: "review.decide", payload };
  assert.deepEqual(parseWorkbookEdit(edit), edit);
  for (const expectedLatestOperationId of [recordId, "legacy-operation"]) {
    const revision = { ...edit, payload: { ...payload, expectedLatestOperationId } };
    assert.deepEqual(parseWorkbookEdit(revision), revision);
  }
  const legacy = { transactionId: payload.transactionId, expected: payload.expected, decision: payload.decision, note: payload.note };
  assert.equal(JSON.stringify(parseWorkbookEdit({ ...edit, payload: legacy })), JSON.stringify({ ...edit, payload: legacy }));
  assert.equal(parseWorkbookEdit({ ...edit, payload: { ...payload, expectedLatestOperationId: null } }), null);
  assert.equal(parseWorkbookEdit({ ...edit, payload: { ...payload, note: " " } }), null);
  assert.equal(parseWorkbookEdit({ ...edit, payload: { ...payload, transactionId: "2026-11:22" } }), null);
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

test("dashboard saves enforce the bucket limit while older layouts remain readable", () => {
  const accepted = { id: recordId, title: "Spending", metric: "net", period: "day",
    start: "2024-01-01", end: "2024-12-31" };
  const overlong = { ...accepted, end: "2025-01-01" };
  const edit = { requestId, type: "dashboard.save", payload: { expectedRevision: recordId, charts: [accepted] } };
  assert.deepEqual(parseChartConfigs([overlong]), [overlong]);
  assert.equal(parseWorkbookEdit({ ...edit, payload: { ...edit.payload, charts: [overlong] } }), null);
  assert.deepEqual(parseWorkbookEdit(edit), edit);

  const weekly = { ...accepted, period: "week", start: "2024-01-07", end: "2031-01-05" };
  assert.ok(parseWorkbookEdit({ ...edit, payload: { ...edit.payload, charts: [weekly] } }));
  assert.equal(parseWorkbookEdit({
    ...edit, payload: { ...edit.payload, charts: [{ ...weekly, end: "2031-01-06" }] },
  }), null);
});

test("dashboard saves preserve long Unicode category names", () => {
  const category = "類".repeat(MAX_CATEGORY_LENGTH);
  const charts = Array.from({ length: 8 }, (_, index) => ({
    id: `00000000-0000-4000-8000-00000000000${index}`, title: "表".repeat(80),
    metric: "net", period: "day", start: "2024-01-01", end: "2024-12-31", kind: "line",
    category, card: "支".repeat(300),
  }));
  const edit = { requestId, type: "dashboard.save", payload: { expectedRevision: recordId, charts } };
  assert.ok(Buffer.byteLength(JSON.stringify(edit)) > 16 * 1024);
  assert.deepEqual(parseWorkbookEdit(edit), edit);
  assert.equal(parseChartConfigs([{ ...charts[0], category: `${category}類` }]), null);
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

test("merchant rules accept category names up to the shared category limit", () => {
  const category = "類".repeat(MAX_CATEGORY_LENGTH);
  const payload = { merchant: "Example shop", category, subcategory: "" };
  const edit = { requestId, type: "merchant.rule.add", payload };
  assert.deepEqual(parseWorkbookEdit(edit), edit);
  assert.equal(parseWorkbookEdit({ ...edit, payload: { ...payload, category: `${category}類` } }), null);
});

test("category additions accept names and an optional parent selection", () => {
  const payload = { name: " Home projects ", parent: "" };
  assert.deepEqual(parseWorkbookEdit({ requestId, type: "category.add", payload })?.payload,
    { name: "Home projects", parent: "" });
  assert(parseWorkbookEdit({ requestId, type: "category.add", payload: { name: "Tools", parent: "Home projects" } }));
  assert.equal(parseWorkbookEdit({ requestId, type: "category.add", payload: { name: "#REF!", parent: "" } }), null);
  assert.equal(parseWorkbookEdit({ requestId, type: "category.add", payload: { name: "X".repeat(101), parent: "Home" } }), null);
});

test("one-off categories require a stable email ID and guard clearing with a saved revision", () => {
  const payload = { transactionId: "abc123abc123", category: "Travel", subcategory: "Lodging", expectedRevision: "" };
  const edit = { requestId, type: "transaction.category.set", payload };
  assert.deepEqual(parseWorkbookEdit(edit)?.payload, payload);
  assert.equal(parseWorkbookEdit({ ...edit, payload: { ...payload, transactionId: "2026-12:7" } }), null);
  assert.equal(parseWorkbookEdit({ ...edit, payload: { ...payload, category: "", subcategory: "" } }), null);
  assert(parseWorkbookEdit({ ...edit, payload: { ...payload, category: "", subcategory: "", expectedRevision: requestId } }));
});

test("reimbursement edits validate cents and retain revisions when cleared", () => {
  const expectedBalance = { originalMinor: 5_000, expectedMinor: 3_000, receivedMinor: 500 };
  const payload = { transactionId: "abc123abc123", expectedMinor: 2_500, receivedMinor: 3_000, expectedRevision: "",
    expectedBalance, expectedLinkedBalance: expectedBalance };
  const edit = { requestId, type: "transaction.reimbursement.set", payload };
  assert.deepEqual(parseWorkbookEdit(edit), edit);
  assert.equal(parseWorkbookEdit({ ...edit, payload: { ...payload, receivedMinor: 2.5 } }), null);
  assert.equal(parseWorkbookEdit({ ...edit, payload: { ...payload, expectedBalance: undefined } }), null);
  assert.equal(parseWorkbookEdit({ ...edit, payload: { ...payload, expectedLinkedBalance: { ...expectedBalance, extra: 1 } } }), null);
  assert.equal(parseWorkbookEdit({ ...edit, payload: { ...payload, expectedMinor: null } }), null);
  const cleared = { ...edit, payload: { ...payload, expectedMinor: null, receivedMinor: 0, expectedRevision: recordId } };
  assert.deepEqual(parseWorkbookEdit(cleared), cleared);
});

test("deletion can start without a revision, but restoration requires one", () => {
  const expected = { date: "2026-12-01", merchant: "Sample store", amountMinor: 5000 };
  const payload = { transactionId: "abc123abc123", deleted: true, expectedRevision: "", expected };
  const edit = { requestId, type: "transaction.deletion.set", payload };
  assert.deepEqual(parseWorkbookEdit(edit), edit);
  assert.equal(parseWorkbookEdit({ ...edit, payload: { ...payload, transactionId: "2026-11:5" } }), null);
  assert.equal(parseWorkbookEdit({ ...edit, payload: { ...payload, deleted: false } }), null);
  assert.equal(parseWorkbookEdit({ ...edit, payload: { ...payload, expected: undefined } }), null);
  assert.equal(parseWorkbookEdit({ ...edit, payload: { ...payload, expected: { ...expected, amountMinor: 1.5 } } }), null);
  const restore = { ...edit, payload: { transactionId: payload.transactionId, deleted: false, expectedRevision: recordId } };
  assert.deepEqual(parseWorkbookEdit(restore), restore);
});

test("chart layouts round-trip multi-card selections and rolling windows", () => {
  const chart = {
    id: recordId, title: "Monthly spending", metric: "gross", period: "month",
    start: "2026-01-01", end: "2026-12-31", kind: "combo",
    cards: ["Card A", "Card B"], showTotal: true, showSelectedTotal: true,
    relative: { count: 12, unit: "month" },
  };
  const edit = { requestId, type: "dashboard.save", payload: { expectedRevision: recordId, charts: [chart] } };
  assert.deepEqual(parseChartConfigs([chart]), [chart]);
  assert.deepEqual(parseWorkbookEdit(edit), edit);
  assert.deepEqual(parseChartConfigs([{ ...chart, cards: "all" }]), [{ ...chart, cards: "all" }]);
  assert.deepEqual(parseChartConfigs([{ ...chart, cards: [] }]), [{ ...chart, cards: [] }]);
  for (const patch of [
    { cards: ["Card A", "Card A"] }, { cards: [""] }, { cards: [1] }, { cards: "bad" },
    { card: "Legacy", cards: ["Card A"] }, { showTotal: 1 }, { showSelectedTotal: "yes" },
    { relative: { count: 0, unit: "day" } }, { relative: { count: 1.5, unit: "day" } },
    { relative: { count: 1, unit: "bad" } }, { relative: { count: 2, unit: "week", extra: true } },
  ]) assert.equal(parseChartConfigs([{ ...chart, ...patch }]), null, JSON.stringify(patch));
  // Validate the active rolling interval, not the retained fixed interval.
  assert.ok(parseWorkbookEdit({ ...edit, payload: { ...edit.payload, charts: [
    { ...chart, period: "day", start: "2020-01-01", relative: { count: 14, unit: "day" } },
  ] } }));
  assert.equal(parseWorkbookEdit({ ...edit, payload: { ...edit.payload, charts: [
    { ...chart, period: "day", relative: { count: 367, unit: "day" } },
  ] } }), null);
});

test("rule updates and deletions require a complete snapshot inside the rule table", () => {
  const expected = { row: 206, merchant: "Cafe", category: "Food", subcategory: "", enabled: false };
  const replacement = { merchant: "Cafe West", category: "Food", subcategory: "Coffee", enabled: true };
  const update = { requestId, type: "merchant.rule.update", payload: { expected, replacement } };
  const remove = { requestId, type: "merchant.rule.delete", payload: { expected } };
  assert.deepEqual(parseWorkbookEdit(update), update);
  assert.deepEqual(parseWorkbookEdit(remove), remove);
  assert.equal(parseWorkbookEdit({ ...remove, payload: update.payload }), null);
  for (const row of [6, 7.5, 207]) {
    assert.equal(parseWorkbookEdit({ ...remove, payload: { expected: { ...expected, row } } }), null);
  }
  for (const changes of [{ enabled: undefined }, { merchant: "" }, { category: "" }, { row: 7 }]) {
    assert.equal(parseWorkbookEdit({ ...update, payload: { expected, replacement: { ...replacement, ...changes } } }), null);
  }
  assert.equal(parseWorkbookEdit({ ...remove, payload: { expected: { ...expected, enabled: "false" } } }), null);
});

test("reconciliation validates dates, compares snapshots and writes only B4 and E4", async () => {
  const { planBalance } = await import("./balance");
  const payload = { balance: 12005, expected: 0, day: "2025-12-31", asOf: null };
  const edit = { type: "checking.reconcile", requestId, payload };
  assert.ok(parseWorkbookEdit(edit));
  for (const change of [{ day: "2999-01-01" }, { balance: 1.2 }, { asOf: "invalid" }])
    assert.equal(parseWorkbookEdit({ ...edit, payload: { ...payload, ...change } }), null);
  const label = (stringValue: string) => ({ userEnteredValue: { stringValue } });
  const headers = [label("Opening balance"), {}, {}, label("Balance as of")];
  const cells = [{}, { userEnteredValue: { numberValue: 0 }, effectiveValue: { numberValue: 0 } }];
  const result = planBalance(41, [headers, cells], payload);
  assert.equal(result.requests.length, 2);
  assert.match(JSON.stringify(result.requests), /"rowIndex":3,"columnIndex":1/);
  assert.match(JSON.stringify(result.requests), /"rowIndex":3,"columnIndex":4/);
  assert.throws(() => planBalance(41, [headers, cells], { ...payload, expected: 100 }));
  assert.throws(() => planBalance(41, [headers, [{}, { userEnteredValue: { formulaValue: "=0" } }]], payload));
});
