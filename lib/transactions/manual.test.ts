import { spendingChanges } from "../reports/comparison";
import { budgetsForMonth, budgetProgress } from "../preferences/budgets";
import assert from "node:assert/strict";
import test from "node:test";
import { buildChartDataset } from "../charts/dataset";
import { buildMonthlyReport, categoryTotals, summarizeContributions } from "../reports/monthly";
import { parseWorkbookEdit, type ManualEntry } from "../workbook/schema";
import { filterDeletedTransactions } from "./deletion";
import { parseTransactionFilters, parseTransactions } from "./data";
import { duplicatePairs, possibleMatch } from "./duplicates";
import { transactionFixture } from "./fixtures";
import { ACTIVITY_HEADERS } from "../planning/cash-flow";
import { manualChange, planManual } from "./manual";
import { manualCapacity, manualHeaders, manualNetRows, manualTransaction, manualValues, parseManualRows } from "./manual-ledger";
import { GROSS_REPORT_HEADER, NET_REPORT_HEADER } from "./report-identity";

const requestId = "d3f05b82-f037-488a-aaa0-1a5258d1cc68";
const entry: ManualEntry = {
  id: "ca98a220-67d8-4940-8d31-90abfda8a048", date: "2024-11-26", merchant: "Corner Bookshop",
  cents: 2500, account: "Cash", category: "Shopping", subcategory: "Books", memo: "A gift",
  tags: "reading", deleted: false, revision: "51ab3c04-dc36-41bc-9c93-831e52b54257",
};
const edit = (fields: Partial<ManualEntry>) => ({
  requestId, type: "transaction.manual.set" as const, payload: { entry: { ...entry, ...fields }, confirmDuplicate: false },
});
const entries = parseManualRows([manualHeaders, manualValues(entry)]);
const ledger = { tab: undefined, next: 3, entries };

test("manual expenses require a valid literal entry and integer cents", () => {
  assert.deepEqual(parseWorkbookEdit(edit({ revision: "" })), edit({ revision: "" }));
  for (const bad of [{ cents: -1 }, { cents: 0.5 }, { memo: "=A1" }, { revision: "", deleted: true },
    { date: "2024-02-31" }, { id: "email-abc" }, { category: "#REF!" }, { date: "2199-12-31" }]) {
    assert.equal(parseWorkbookEdit(edit(bad)), null);
  }
  assert.throws(() => parseManualRows([manualHeaders, manualValues(entry), manualValues(entry)]));
  assert.throws(() => parseManualRows([manualHeaders, manualValues({ ...entry, revision: "" })]));
  assert.throws(() => parseManualRows([["Unexpected"]]));
});

test("manual changes guard stale revisions, capacity and deletion data", () => {
  const change = manualChange(ledger, edit({ merchant: "Bookshop" }));
  assert.equal(change.row, 2);
  assert.equal(change.saved.revision, requestId);
  assert.equal(manualTransaction(change.saved).summary.key, manualTransaction(entry).summary.key);
  assert.throws(() => manualChange(ledger, edit({ revision: "" })), /changed/);
  assert.throws(() => manualChange(ledger, edit({ revision: requestId })), /changed/);
  const deleted = manualChange(ledger, edit({ deleted: true, cents: 50 })).saved;
  assert.equal(deleted.cents, entry.cents);
  const removed = parseManualRows([manualHeaders, manualValues(deleted)]);
  assert.deepEqual(manualNetRows(removed), []);
  const deletedList = filterDeletedTransactions({ rows: new Map(), prepared: true },
    [manualTransaction(deleted)], parseTransactionFilters(new URLSearchParams("deleted=1"))!, false);
  assert.equal(deletedList.deletedItems[0].summary?.merchant, entry.merchant);
  const restored = manualChange({ ...ledger, entries: removed }, { ...edit({ revision: requestId }), requestId: entry.revision });
  assert.deepEqual(restored.saved, entry);
  const empty = { ...ledger, entries: new Map(), next: manualCapacity };
  assert.equal(manualChange(empty, edit({ revision: "" })).row, manualCapacity);
  assert.throws(() => manualChange({ ...empty, next: manualCapacity + 1 }, edit({ revision: "" })), /full/);
});

test("manual spending feeds monthly net and charts once, and never gross", () => {
  const ranges = [[GROSS_REPORT_HEADER], [NET_REPORT_HEADER, ...manualNetRows(entries)]];
  const now = new Date("2024-11-28T16:00:00Z");
  const report = buildMonthlyReport(ranges, "2024-11", now, "sheets");
  assert.equal(report.status, "ready");
  assert.equal(report.netBudgetSpendingMinor, 2500);
  assert.equal(report.grossCardChargesMinor, 0);
  assert.equal(report.contributions.net[0].transactionKey, manualTransaction(entry).summary.key);
  assert.equal(summarizeContributions(report.contributions, ["Cash"], ["Shopping"]).netBudgetSpendingMinor, 2500);
  assert.equal(summarizeContributions(report.contributions, ["Cash"], ["Dining"]).netBudgetSpendingMinor, 0);
  assert.equal(summarizeContributions(report.contributions, ["Card"]).netBudgetSpendingMinor, 0);
  const chart = buildChartDataset(ranges, now, "sheets");
  assert.equal(chart.days[0].net, 2500);
  assert.equal(chart.days[0].gross, null);
});

test("duplicate candidates include later imports, exclude credits, stale dates, holds, and other card accounts", () => {
  const rows = parseTransactions(transactionFixture).map(tx => tx.summary);
  assert.equal(duplicatePairs(rows).length, 1);
  const manual = manualTransaction({ ...entry, date: "2026-11-23", merchant: "CORNER-BOOKSHOP" }).summary;
  assert.ok(possibleMatch(manual, rows[0]));
  assert.equal(duplicatePairs([manual, rows[0]])[0][0].key, rows[0].key);
  assert.equal(possibleMatch(manual, manual), false);
  assert.equal(possibleMatch(rows[0], { ...rows[1], cardEnding: "9999" }), false);
  for (const fields of [{ status: "Deleted" }, { date: "2026-11-27" }, { amountMinor: 2501 },
    { type: "Credit" }, { status: "Hold" }, { merchant: "Different" }]) {
    assert.equal(possibleMatch(manual, { ...rows[0], ...fields }), false);
  }
});

test("a manual save checks imports, rejects duplicates before writing, then plans one audited sheet creation", async t => {
  const original = process.env.GOOGLE_SHEETS_SPREADSHEET_ID;
  const environment = process.env.VERCEL_ENV;
  process.env.GOOGLE_SHEETS_SPREADSHEET_ID = "fixture";
  process.env.VERCEL_ENV = "test";
  t.after(() => {
    if (original === undefined) delete process.env.GOOGLE_SHEETS_SPREADSHEET_ID;
    else process.env.GOOGLE_SHEETS_SPREADSHEET_ID = original;
    if (environment === undefined) delete process.env.VERCEL_ENV;
    else process.env.VERCEL_ENV = environment;
  });
  const settings = [
    ["Spending Category", "", "", "", "Shopping subcategory", "", "", "Spending Category", "Subcategory"],
    ["Shopping", "", "", "", "Books"],
  ];
  const rows = [transactionFixture[0], [...transactionFixture[1]]];
  const raw = [rows[0], [Date.parse(entry.date) / 86400000 + 25569, ...rows[1].slice(1)]];
  t.mock.method(globalThis, "fetch", async (url: URL, request: RequestInit) => {
    assert.equal(request.method, "GET");
    const ranges = new URL(url).searchParams.getAll("ranges");
    return Response.json({ valueRanges: ranges.map(range => ({
      values: range === "settings" ? settings : range.includes("Budget Data") ? raw : [ACTIVITY_HEADERS],
    })) });
  });
  const access = { id: "fixture", token: "fixture", actor: "fixture" };
  const draft = edit({ revision: "" });
  await assert.rejects(planManual(access, [], draft, ["settings"]), /Possible duplicate/);
  await assert.rejects(planManual(access, [], edit({ revision: "", category: "Unknown" }), ["settings"]), /existing category/);
  draft.payload.confirmDuplicate = true;
  const mutation = await planManual(access, [], draft, ["settings"]);
  assert.equal(mutation.requests.length, 3);
  assert.ok(mutation.requests[0].addSheet);
  assert.equal(mutation.audit[0], "manual-" + entry.id);
  assert.equal(JSON.parse(mutation.audit[2]).revision, requestId);
});

test("manual purchases reach matched-day comparisons and only use the budget in effect for the month", () => {
  const prior = { ...entry, id: requestId, date: "2024-10-26", cents: 1700 };
  const both = parseManualRows([manualHeaders, manualValues(entry), manualValues(prior)]);
  const ranges = [[GROSS_REPORT_HEADER], [NET_REPORT_HEADER, ...manualNetRows(both)]];
  const history = [{ category: "Shopping", limit: 2000 }, { category: "Shopping", limit: 3000, effective: "2024-11" }];
  const now = new Date("2024-11-28T16:00:00Z");
  for (const [month, remaining] of [["2024-11", 500], ["2024-10", 300]] as const) {
    const report = buildMonthlyReport(ranges, month, now, "sheets");
    assert.equal(report.status, "ready");
    assert.equal(budgetProgress(budgetsForMonth(history, month), categoryTotals(report.contributions.net))[0].remaining, remaining);
    if (month === "2024-11") {
      assert.ok(report.comparison);
      assert.equal(spendingChanges(report.comparison, "merchant")[0].delta, 800);
      assert.equal(spendingChanges(report.comparison, "category")[0].delta, 800);
    }
  }
});
