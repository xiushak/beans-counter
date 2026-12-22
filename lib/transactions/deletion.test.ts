import assert from "node:assert/strict";
import { test } from "node:test";
import { buildMonthlyReport } from "../reports/monthly";
import { monthlyReportFixture } from "../reports/fixtures";
import { parseTransactionFilters, parseTransactions, TRANSACTION_HEADER } from "./data";
import {
  canDeleteFromReports, filterDeletedReportRows, filterDeletedTransactions, grossReportEmailId, isTransactionDeleted,
  matchesDeletionSnapshot, parseTransactionDeletions,
  transactionDeletionTabDefinition,
} from "./deletion";

const first = "12abcdef12345678";
const second = "12abcdef12345679";
const revision = "0683d54e-3097-42e4-a8c2-9886d28fa323";
const deletionHeaders = transactionDeletionTabDefinition.headers;

function reportRows() {
  const [grossFixture, netFixture] = monthlyReportFixture;
  const firstGross = [...grossFixture[1], "Posted", `https://mail.google.com/mail/u/0/#all/${first}`];
  const secondGross = [...grossFixture[2], "Posted", `https://mail.google.com/mail/u/0/#all/${second}`];
  const gross = [[...grossFixture[0], "Status", "Gmail source"], firstGross, secondGross];
  const canonical = [
    TRANSACTION_HEADER,
    [...firstGross.slice(0, 8), "Shopping", "", "", first, "", firstGross[8]],
    [...secondGross.slice(0, 8), "Other", "", "", second, "", secondGross[8]],
  ];
  const netRows = [
    [...netFixture[1].slice(0, 9), first, "", firstGross[8], 10],
    [...netFixture[1].slice(0, 9), first, "", "", 15],
    [...netFixture[2].slice(0, 9), second, "", secondGross[8], 25],
  ];
  return { gross, net: [netFixture[0], ...netRows], canonical };
}

test("deleted charges and their split allocations stay out of gross and net totals", () => {
  const { gross, net, canonical } = reportRows();
  const deleted = parseTransactionDeletions([deletionHeaders, [first, true, revision]]);
  assert.ok(deleted);
  assert.ok(canDeleteFromReports(gross, net, canonical, first));
  assert.ok(isTransactionDeleted(deleted, first));
  assert.equal(grossReportEmailId(gross[1], gross[0]), first);

  const ranges = filterDeletedReportRows(gross, net, canonical, deleted);
  assert.ok(ranges);
  const report = buildMonthlyReport(ranges, "2026-11");
  assert.ok(report.status === "ready");
  assert.equal(report.grossCardChargesMinor, 2500);
  assert.equal(report.netBudgetSpendingMinor, 2500);
  assert.deepEqual(report.contributions.gross.map(({ key }) => key), ["gross-1"]);
  assert.deepEqual(report.contributions.net.map(({ key }) => key), ["net-2"]);
});

test("restoring a transaction retains its revision and includes it in reports again", () => {
  const { gross, net, canonical } = reportRows();
  const restored = parseTransactionDeletions([deletionHeaders, [first, false, revision]]);
  assert.ok(restored);
  assert.equal(restored.rows.get(first)?.revision, revision);
  assert.equal(isTransactionDeleted(restored, first), false);
  assert.deepEqual(filterDeletedReportRows(gross, net, canonical, restored), [gross, net]);
});

test("deletion is unavailable without a unique canonical email and matching gross row", () => {
  const { gross, net, canonical } = reportRows();
  assert.equal(canDeleteFromReports(gross.map((row) => row.slice(0, 7)), net, canonical, first), false);
  assert.equal(canDeleteFromReports(gross, net, [...canonical, canonical[1]], first), false);
  assert.equal(canDeleteFromReports(gross, net, [...canonical.slice(0, 1), [...canonical[1].slice(0, 6), 30, ...canonical[1].slice(7)]], first), false);
  assert.equal(canDeleteFromReports(gross, [[...net[0]], [...net[1].slice(0, 11), gross[2][8], 10]], canonical, first), false);
});

test("unrelated net rows with a copied ID and blank Gmail fail deletion and filtering", () => {
  const { gross, net, canonical } = reportRows();
  const deleted = parseTransactionDeletions([deletionHeaders, [first, true, revision]]);
  assert.ok(deleted);
  for (const [column, value] of [[0, 46415], [1, "Other card"], [2, "Other merchant"], [3, "Credit"],
    [10, "https://docs.google.com/spreadsheets/d/book/edit#gid=123&range=B9"], [11, gross[2][8]]] as const) {
    const wrong = net.map((row) => [...row]);
    wrong[2][column] = value;
    assert.equal(canDeleteFromReports(gross, wrong, canonical, first), false, `column ${column}`);
    assert.equal(filterDeletedReportRows(gross, wrong, canonical, deleted), null, `column ${column}`);
  }
  const validSplits = net.map((row) => [...row]);
  validSplits[2][1] = ` ${validSplits[2][1]} `;
  validSplits[2][4] = 15;
  validSplits[2][6] = "Books";
  assert.equal(canDeleteFromReports(gross, validSplits, canonical, first), true);
  assert.ok(filterDeletedReportRows(gross, validSplits, canonical, deleted));
});

test("trash keeps tombstones when normalized rows vanish or lose their unique verified source", () => {
  const { canonical } = reportRows();
  const deleted = parseTransactionDeletions([deletionHeaders, [first, true, revision], [second, false, revision]]);
  const filters = parseTransactionFilters(new URLSearchParams("deleted=1"));
  assert.ok(deleted && filters);
  const missingEmail = [...canonical[1]];
  missingEmail[13] = "";
  const competingEmail = [...canonical[2]];
  competingEmail[13] = canonical[1][13];

  for (const rows of [[], [canonical[0], missingEmail], [...canonical, canonical[1]], [...canonical, competingEmail]]) {
    const transactions = rows.length ? parseTransactions(rows) : [];
    const list = filterDeletedTransactions(deleted, transactions, filters, true);
    assert.equal(list.total, 1);
    assert.deepEqual(list.items, []);
    assert.deepEqual(list.deletedItems.map(({ transactionId, revision, canRestore, summary }) =>
      [transactionId, revision, canRestore, summary]), [[first, revision, true, undefined]]);
  }

  const list = filterDeletedTransactions(deleted, parseTransactions(canonical), filters, true);
  assert.equal(list.deletedItems[0]?.summary?.merchant, "Corner Bookshop");
  assert.equal(list.deletedItems[0]?.summary?.amountMinor, 2500);
});

test("delete confirmation compares the approved date, merchant, and amount in cents", () => {
  const { canonical } = reportRows();
  const expected = { date: "2026-11-26", merchant: "Corner Bookshop", amountMinor: 2500 };
  assert.equal(matchesDeletionSnapshot(canonical[1], expected), true);
  assert.equal(matchesDeletionSnapshot(canonical[1], { ...expected, date: "2026-11-27" }), false);
  assert.equal(matchesDeletionSnapshot(canonical[1], { ...expected, merchant: "Somewhere Else" }), false);
  assert.equal(matchesDeletionSnapshot(canonical[1], { ...expected, amountMinor: 2501 }), false);
});

test("deleted report rows reject ambiguous sources after a workbook schema change", () => {
  const { gross, net, canonical } = reportRows();
  const deleted = parseTransactionDeletions([deletionHeaders, [first, true, revision]]);
  assert.ok(deleted);
  assert.equal(filterDeletedReportRows(gross, net, [], deleted), null);
  assert.equal(filterDeletedReportRows([...gross, gross[1]], net, canonical, deleted), null);
  assert.equal(filterDeletedReportRows(gross, net, [...canonical, canonical[1]], deleted), null);
  assert.equal(filterDeletedReportRows([gross[0], gross[2]], net, canonical, deleted), null);
});

test("deletion follows the verified transaction through an import and month move", () => {
  const { gross, net, canonical } = reportRows();
  const deleted = parseTransactionDeletions([deletionHeaders, [first, true, revision]]);
  assert.ok(deleted);
  const shiftedGross = [gross[0], gross[2], [46415, ...gross[1].slice(1)]];
  const shiftedCanonical = [canonical[0], canonical[2], [46415, ...canonical[1].slice(1)]];
  const shiftedNet = [net[0], net[3], [46415, ...net[1].slice(1)], [46415, ...net[2].slice(1)]];

  const filtered = filterDeletedReportRows(shiftedGross, shiftedNet, shiftedCanonical, deleted);
  assert.deepEqual(filtered, [[gross[0], gross[2], []], [net[0], net[3], [], []]]);
});

test("malformed or duplicate deletion records fail closed", () => {
  assert.equal(parseTransactionDeletions([deletionHeaders, [first, true, revision], [first, true, revision]]), null);
  assert.equal(parseTransactionDeletions([deletionHeaders, [first, "=TRUE()", revision]]), null);
  assert.equal(parseTransactionDeletions([deletionHeaders, [first, true, ""]]), null);
});
