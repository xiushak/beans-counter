import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import test from "node:test";
import {
  CANONICAL_HEADER, filterTransactions, findTransaction, hasAmbiguousSource, indexTransactionsById,
  parseTransactionFilters, parseTransactions, parseWorkbookLocator,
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

test("lists and filters trimmed card and category labels without changing raw row identity", () => {
  const [header, row] = transactionFixture;
  const clean: unknown[] = [...row];
  clean[8] = "Household  Supplies";
  const padded = [...clean];
  padded[2] = " Sample Everyday Card ";
  padded[8] = " Household  Supplies ";

  const transactions = parseTransactions([header, padded, clean]);
  const filters = parseTransactionFilters(new URLSearchParams({ card: " Sample Everyday Card ", category: " Household  Supplies " }));
  assert(filters);
  const result = filterTransactions(transactions, filters);
  assert.deepEqual(result.cards, ["Sample Everyday Card"]);
  assert.deepEqual(result.categories, ["Household  Supplies"]);
  assert.equal(result.total, 2);
  assert(result.items.every(({ card, category }) => card === "Sample Everyday Card" && category === "Household  Supplies"));
  assert.equal(transactions[0].cells, padded);
  assert.notEqual(
    parseTransactions([header, padded])[0].summary.key,
    parseTransactions([header, clean])[0].summary.key,
  );
});

test("filters by a 250-character category and rejects a longer category filter", () => {
  const [header, row] = transactionFixture;
  const category = "C".repeat(250);
  const cells: unknown[] = [...row];
  cells[8] = category;
  const transactions = parseTransactions([header, cells]);
  const filters = parseTransactionFilters(new URLSearchParams({ category }));
  assert(filters);
  const result = filterTransactions(transactions, filters);
  assert.deepEqual(result.categories, [category]);
  assert.equal(result.items.length, 1);
  assert.equal(result.items[0].category, category);
  assert.equal(parseTransactionFilters(new URLSearchParams({ category: category + "C" })), null);
});

test("identical source snapshots are distinct when read and ambiguous when edited", () => {
  const [header, row] = transactionFixture;
  const duplicateAtDifferentLocation: unknown[] = [...row];
  duplicateAtDifferentLocation[12] = "https://docs.google.com/spreadsheets/d/sample-id/edit#gid=10&range=B7";
  const items = parseTransactions([header, row, duplicateAtDifferentLocation]);
  assert.notEqual(items[0].summary.key, items[1].summary.key);
  assert.equal(hasAmbiguousSource(items[0], items), true);
});

test("a conflicting Gmail alias invalidates both transaction IDs regardless of row order", () => {
  const [header, row, other] = transactionFixture;
  const originalId = "12abcdef12345678";
  const conflictingId = "12abcdef12345679";
  const gmail = `https://mail.google.com/mail/u/0/#inbox/${originalId}`;
  const original = [...row.slice(0, 11), originalId, "", gmail];
  const conflicting = [...other.slice(0, 11), conflictingId, "", ` ${gmail} `];
  assert.equal(indexTransactionsById(parseTransactions([header, original])).get(originalId)?.cells, original);
  for (const rows of [[original, conflicting], [conflicting, original]]) {
    const index = indexTransactionsById(parseTransactions([header, ...rows]));
    assert.equal(index.get(originalId), null);
    assert.equal(index.get(conflictingId), null);
  }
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

test("a correction snapshot distinguishes otherwise identical source rows by raw tags and memo", () => {
  const [header, row] = transactionFixture;
  const original = [...row.slice(0, 10), "summer\r\ntrip", ...row.slice(11, 15), "A book\rfor the train"];
  const canonical = [...original.slice(0, 8), "", "", "Raw category", "", original[10], original[15]];
  const uuid = "2c3de8ef-d978-4701-92cf-be960979690c";
  const snapshot = validateEditSnapshot(original, [CANONICAL_HEADER], [canonical], [["Beans Record ID"]], [[uuid]]);
  assert(snapshot);
  assert.equal(snapshot.fields.category, "Raw category");
  assert.equal(sourceIdentity(canonical), snapshot.identity);

  // Another row can retain the same B:K and category beneath this record ID after a partial reorder.
  for (const [normalizedIndex, canonicalIndex, value] of [[10, 12, "summertrip"], [15, 13, "A book\nfor the train"]] as const) {
    const other = [...original];
    other[normalizedIndex] = value;
    const moved = [...canonical];
    moved[canonicalIndex] = value;
    const transactions = parseTransactions([header, original, other]);
    assert.equal(hasAmbiguousSource(transactions[0], transactions), false);
    assert.notEqual(sourceIdentity(moved), snapshot.identity);
  }
});

test("detail URLs survive the first memo filling omitted email cells and the last memo being cleared", () => {
  const [header, row] = transactionFixture;
  const short = [...row.slice(0, 12), "https://docs.google.com/spreadsheets/d/sample-id/edit#gid=10&range=B6"];
  const withMemo = [...short, "", "", "First memo"];
  const before = parseTransactions([header, short, [], short]);
  const after = parseTransactions([header, withMemo, [], withMemo]);

  assert.deepEqual(before.map(({ summary }) => summary.key), after.map(({ summary }) => summary.key));
  const legacyIdentity = JSON.stringify([...short.slice(0, 8), ...short.slice(11, 15)]);
  const legacyKey = createHash("sha256").update(legacyIdentity).digest("base64url");
  const legacyDuplicateKey = createHash("sha256").update(legacyIdentity).update(":2").digest("base64url");
  assert.equal(findTransaction(after, legacyKey), after[0]);
  assert.equal(findTransaction(after, legacyDuplicateKey), after[1]);
  assert.equal(findTransaction(before, after[1].summary.key), before[1]);
});

test("legacy full-row duplicate links use the sheet row offset even when blank rows are skipped", () => {
  const [header, row] = transactionFixture;
  const transactions = parseTransactions([header, row, [], row]);
  const key = createHash("sha256").update(JSON.stringify(row)).update(":2").digest("base64url");
  assert.equal(findTransaction(transactions, key), transactions[1]);
});

test("legacy padded URLs still select the original row when new keys normalize blank cells", () => {
  const [header, row] = transactionFixture;
  const short = [...row.slice(0, 8), "Short row category"];
  const padded = [...row.slice(0, 8), "Padded row category", "", "", "", "", "", "", "Existing memo"];
  const before = parseTransactions([header, short, padded]);
  const legacyIdentity = JSON.stringify([...padded.slice(0, 8), ...padded.slice(11, 15)]);
  const legacyKey = createHash("sha256").update(legacyIdentity).digest("base64url");
  assert.equal(findTransaction(before, legacyKey), before[1]);

  const withMemo = [...short, "", "", "", "", "", "", "First memo"];
  const after = parseTransactions([header, withMemo, padded.slice(0, 9)]);
  assert.equal(findTransaction(after, before[0].summary.key), after[0]);
  assert.equal(findTransaction(after, before[1].summary.key), after[1]);
});

test("combines multi-select groups and retains all subcategory options across searches", () => {
  const rows = parseTransactions(transactionFixture);
  const params = new URLSearchParams("card=Sample+Everyday+Card&card=Venmo&category=Shopping&category=Dining");
  params.append("subcategory", " Books ");
  params.append("subcategory", "Shared meals");
  params.append("subcategory", "Cafe");
  const filters = parseTransactionFilters(params);
  assert(filters);
  const result = filterTransactions(rows, filters);
  assert.equal(result.total, 3);
  assert.deepEqual(result.subcategories, ["Books", "Cafe", "Shared meals"]);
  const books = filterTransactions(rows, { ...filters, subcategory: ["Books"], q: "train" });
  assert.equal(books.total, 1);
  assert.deepEqual(books.subcategories, result.subcategories);
  assert.equal(filterTransactions(rows, { ...filters, subcategory: ["Cafe"] }).total, 0);
  params.append("subcategory", "X".repeat(251));
  assert.equal(parseTransactionFilters(params), null);
});

test("whole categories and parent-specific children combine without matching sibling labels", () => {
  const [header, book] = transactionFixture;
  const row = (category: string, child: string) => {
    const cells: unknown[] = [...book];
    cells[8] = category;
    cells[9] = child;
    return cells;
  };
  const rows = parseTransactions([header, row("Home", "Books"), row("Home", "Supplies"),
    row("Shopping", "Books"), row("Office", "Books"), row("Office", "Pens")]);
  const params = new URLSearchParams({ category: "Shopping" });
  params.append("child", JSON.stringify(["Home", "Books"]));
  params.append("child", JSON.stringify(["Office", "Pens"]));
  const filters = parseTransactionFilters(params);
  assert(filters);
  const result = filterTransactions(rows, filters);
  assert.deepEqual(result.items.map(item => [item.category, item.subcategory]),
    [["Home", "Books"], ["Shopping", "Books"], ["Office", "Pens"]]);
  assert.deepEqual(result.groups[0], { category: "Home", children: ["Books", "Supplies"] });
  params.append("child", "broken");
  assert.equal(parseTransactionFilters(params), null);
});

test("changing transaction page size preserves full filtered coverage", () => {
  const rows = Array.from({ length: 11 }, () => parseTransactions(transactionFixture)).flat();
  const filters = parseTransactionFilters(new URLSearchParams("page=2"));
  assert(filters);
  const small = filterTransactions(rows, filters, 25);
  const large = filterTransactions(rows, filters, 100);
  assert.equal(small.items.length, 25);
  assert.equal(small.page, 2);
  assert.equal(large.page, 1);
  assert.equal(large.items.length, rows.length);
  assert.deepEqual(small.coverage, large.coverage);
});
