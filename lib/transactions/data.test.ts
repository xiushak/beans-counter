import assert from "node:assert/strict";
import test from "node:test";
import {
  filterTransactions, parseTransactionFilters, parseTransactions, parseWorkbookLocator,
  safeGmailLink,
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

test("identical source snapshots have distinct read keys", () => {
  const [header, row] = transactionFixture;
  const duplicateAtDifferentLocation: unknown[] = [...row];
  duplicateAtDifferentLocation[12] = "https://docs.google.com/spreadsheets/d/sample-id/edit#gid=10&range=B7";
  const items = parseTransactions([header, row, duplicateAtDifferentLocation]);
  assert.notEqual(items[0].summary.key, items[1].summary.key);
});

test("exposes only validated source links", () => {
  assert.equal(parseWorkbookLocator("https://docs.google.com/spreadsheets/d/other-id/edit#gid=10&range=B6", "sample-id"), null);
  assert.equal(safeGmailLink("https://example.invalid/mail/u/0/#all/sample-id"), undefined);
  assert.equal(safeGmailLink("https://mail.google.com/mail/u/?authuser=test%40example.invalid&extra=unused#all/sample-id"),
    "https://mail.google.com/mail/u/?authuser=test%40example.invalid#all/sample-id");
});
