import assert from "node:assert/strict";
import test from "node:test";
import { indexTransactionsById, parseTransactions, TRANSACTION_HEADER } from "../transactions/data";
import type { TransactionDeletions } from "../transactions/deletion";
import { buildReviewQueue, reviewHeader } from "./queue";
import { attachReviewTransactions } from "./transactions";

const id = "abc123abc123";
const revision = "d3f05b82-f037-488a-aaa0-1a5258d1cc68";
const book = "test-sheet";
const sourceUrl = `https://docs.google.com/spreadsheets/d/${book}/edit#gid=123&range=B11`;
const emailUrl = `https://mail.google.com/mail/u/0/#all/${id}`;
const row = [45675, "Sample shop", 3.25, "Charge alert", "Uncategorized", id];
const source = [45675, 0.5, "Sample card", "", "Sample shop", "Charge", 3.25, "Posted",
  "Shopping", "Books", "", id, sourceUrl, emailUrl];
const transactions = indexTransactionsById(parseTransactions([TRANSACTION_HEADER, source]));
const deleted: TransactionDeletions = { prepared: true, rows: new Map([[id, { row: 2, deleted: true, revision }]]) };
const queueFor = (rows: unknown[][], helpers: unknown[][] = []) =>
  buildReviewQueue([reviewHeader, ...rows], helpers, "sheets", book).items;

test("a verified review item gets the canonical action key and display metadata", () => {
  const items = queueFor([row], [[...row, sourceUrl, emailUrl]]);
  const [linked] = attachReviewTransactions(items, transactions);
  assert.deepEqual(linked.transaction, {
    key: transactions.get(id)?.summary.key, category: "Shopping", subcategory: "Books", timeEt: "12:00:00",
  });
  assert.deepEqual(attachReviewTransactions(items, transactions, deleted), []);
});

test("duplicate and mismatched review rows stay visible without transaction actions", () => {
  const other = [row[0], "Other merchant", 8, ...row.slice(3)];
  for (const items of [queueFor([row, other]), queueFor([other])]) {
    const visible = attachReviewTransactions(items, transactions, deleted);
    assert.equal(visible.length, items.length);
    assert.ok(visible.every((item) => !item.transaction && !item.canPropose));
  }
});

test("conflicting workbook or email evidence prevents linking and suppression", () => {
  for (const items of [
    queueFor([row], [[...row, sourceUrl.replace("B11", "B12"), emailUrl]]),
    queueFor([row], [[...row, sourceUrl, emailUrl + "0"]]),
    queueFor([[...row, "", emailUrl + "0"]]),
    queueFor([row], [[row[0], "Other merchant", ...row.slice(2), sourceUrl, emailUrl]]),
  ]) {
    const [visible] = attachReviewTransactions(items, transactions, deleted);
    assert.ok(visible);
    assert.equal(visible.transaction, undefined);
  }
});
