import assert from "node:assert/strict";
import test from "node:test";
import {
  filterTransactions, hasAmbiguousSource, parseTransactionFilters, parseTransactions, parseWorkbookLocator,
  recordIdColumn, resolveRegisteredMonth, safeGmailLink, sourceIdentity, validateEditSnapshot,
} from "./data";
import { transactionFixture } from "./fixtures";

test("lists private transaction summaries and filters by date, category, and memo", () => {
  const items = parseTransactions(transactionFixture);
  const filters = parseTransactionFilters(new URLSearchParams({ q: "train", from: "2026-11-26", to: "2026-11-26", category: "Shopping" }));
  assert(filters);
  const { items: matched } = filterTransactions(items, filters);
  assert.equal(matched.length, 1);
  assert.equal(matched[0].merchant, "Corner Bookshop");
  assert.equal(matched[0].amountMinor, 2_500);
  assert.equal("memo" in matched[0], false);
  assert.notEqual(items[0].summary.key, items[1].summary.key);
  assert.equal(parseTransactionFilters(new URLSearchParams("month=2026-11&month=2026-12")), null);
  assert.equal(parseTransactionFilters(new URLSearchParams({ from: "2026-02-30" })), null);
});

test("identical source snapshots are distinct when read and ambiguous when edited", () => {
  const [header, row] = transactionFixture;
  const duplicateAtDifferentLocation: unknown[] = [...row];
  duplicateAtDifferentLocation[12] = "https://docs.google.com/spreadsheets/d/sample-id/edit#gid=10&range=B7";
  const items = parseTransactions([header, row, duplicateAtDifferentLocation]);
  assert.notEqual(items[0].summary.key, items[1].summary.key);
  assert.equal(hasAmbiguousSource(items[0], items), true);
});

test("canonical editing requires the configured workbook, registered month, UUID, and matching source", () => {
  const canonicalHeader = ["Transaction date", "Transaction time (ET)", "Card", "Card ending", "Merchant", "Type", "Amount (USD)",
    "Status", "Gmail source", "Additional Gmail source", "Spending Category", "Subcategory", "Tags", "Memo"];
  const [, row] = transactionFixture;
  const snapshot = [...row.slice(0, 8), "", "", "Raw category", "", row[10], row[15]];
  const uuid = "2c3de8ef-d978-4701-92cf-be960979690c";
  const locator = parseWorkbookLocator("https://docs.google.com/spreadsheets/d/sample-id/edit#gid=10&range=B6", "sample-id");
  assert(locator);
  assert.equal(locator.row, 6);
  assert.equal(resolveRegisteredMonth([["Transaction tabs", "Sheet ID"], ["2026-11", 10]], locator.sheetId), "2026-11");
  assert.equal(resolveRegisteredMonth([["Transaction tabs", "Sheet ID"], ["2026-11", 10], ["2026-12", 10]], 10), undefined);
  assert.equal(recordIdColumn("AA"), undefined);
  assert.equal(recordIdColumn("AB"), "AB");
  assert.equal(validateEditSnapshot(row, [canonicalHeader], [snapshot], [["Beans Record ID"]], [[uuid]])?.fields.category, "Raw category");
  assert.equal(validateEditSnapshot(row, [canonicalHeader], [snapshot], [["Different column"]], [[uuid]]), undefined);
  assert.equal(validateEditSnapshot(row, [canonicalHeader], [snapshot], [["Beans Record ID"]], [["row6"]]), undefined);
  snapshot[6] = 30;
  assert.equal(validateEditSnapshot(row, [canonicalHeader], [snapshot], [["Beans Record ID"]], [[uuid]]), undefined);
});

test("exposes only validated source links", () => {
  assert.equal(parseWorkbookLocator("https://docs.google.com/spreadsheets/d/other-id/edit#gid=10&range=B6", "sample-id"), null);
  assert.equal(safeGmailLink("https://example.invalid/mail/u/0/#all/sample-id"), undefined);
  assert.equal(safeGmailLink("https://mail.google.com/mail/u/?authuser=test%40example.invalid&extra=unused#all/sample-id"),
    "https://mail.google.com/mail/u/?authuser=test%40example.invalid#all/sample-id");
});

test("detail URLs survive corrections and source identity detects a transaction shifted under a row ID", () => {
  const [header, row] = transactionFixture;
  const edited: unknown[] = [...row];
  edited[8] = "New category";
  edited[10] = "New tag";
  edited[15] = "New memo";
  assert.equal(parseTransactions([header, row])[0].summary.key, parseTransactions([header, edited])[0].summary.key);
  const source = [...row.slice(0, 8), "first email", ""];
  assert.equal(sourceIdentity(source), sourceIdentity([...source, "Edited category"]));
  assert.notEqual(sourceIdentity(source), sourceIdentity([...source.slice(0, 8), "late email", ""]));
});
