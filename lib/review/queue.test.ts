import test from "node:test";
import assert from "node:assert/strict";
import { buildReviewQueue, reviewHeader } from "./queue";

const item = [45675, "Sample shop", 3.25, "Charge alert", "Uncategorized", "test-review-id"];
const sheetId = "test-sheet";
const internalLink = "https://docs.google.com/spreadsheets/d/test-sheet/edit#gid=123&range=B11";
const mailLink = "https://mail.google.com/mail/u/0/#all/test-review-id";
const queue = (rows: unknown[][], helpers: unknown[][] = []) => buildReviewQueue([reviewHeader, ...rows], helpers, "sheets", sheetId);

test("empty formula sentinel and blank formula rows represent an empty queue", () => {
  assert.deepEqual(queue([["No transactions need review"], [null, "", "", "", "", "", "Open source row"]]).items, []);
  assert.throws(() => queue([["No transactions need review"], item]));
});

test("mistyped headers, dates and financial amounts fail closed", () => {
  assert.throws(() => buildReviewQueue([["Date", "Counterparty"]], [], "sheets"));
  for (const amount of ["3.25", 0.001, NaN, Infinity]) {
    assert.throws(() => queue([[item[0], item[1], amount, ...item.slice(3)]]));
  }
  assert.throws(() => queue([["#REF!", ...item.slice(1)]]));
});

test("evidence links require matching row values, known destinations and transaction ID", () => {
  const [safe] = queue([item], [[...item, internalLink, mailLink]]).items;
  assert.equal(safe.amountMinor, 325);
  assert.equal(safe.sourceUrl, internalLink);
  assert.equal(safe.emailUrl, mailLink);
  const [mismatch] = queue([item], [[item[0], "Another shop", ...item.slice(2), internalLink, mailLink]]).items;
  assert.equal(mismatch.sourceUrl, undefined);
  assert.equal(mismatch.emailUrl, undefined);
  const [bad] = queue([item], [[...item, internalLink.replace("test-sheet", "another-sheet"), mailLink + "2"]]).items;
  assert.equal(bad.sourceUrl, undefined);
  assert.equal(bad.emailUrl, undefined);
});
