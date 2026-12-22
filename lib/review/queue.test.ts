import test from "node:test";
import assert from "node:assert/strict";
import { attachReviewDecisions, buildReviewQueue, reviewDecisionHeader, reviewHeader, reviewTransactionKey } from "./queue";

const item = [45675, "Sample shop", 3.25, "Charge alert", "Uncategorized", "test-review-id"];
const sheetId = "test-sheet";
const internalLink = "https://docs.google.com/spreadsheets/d/test-sheet/edit#gid=123&range=B11";
const mailLink = "https://mail.google.com/mail/u/0/#all/test-review-id";
const queue = (rows: unknown[][], helpers: unknown[][] = []) => buildReviewQueue([reviewHeader, ...rows], helpers, "sheets", sheetId);

test("review categorization can resolve a transaction by email ID without display metadata", () => {
  const [review] = queue([[...item.slice(0, 5), "abc123abc123"]]).items;
  assert.equal(reviewTransactionKey(review), "email-abc123abc123");
  assert.equal(reviewTransactionKey({ ...review, transaction: { key: "canonical-key" } }), "canonical-key");
});

test("review categorization does not invent lookups for missing or invalid email IDs", () => {
  for (const transactionId of ["", "test-review-id", "abc123/abc123", "ABC123ABC123"]) {
    const [review] = queue([[...item.slice(0, 5), transactionId]]).items;
    assert.equal(reviewTransactionKey(review), undefined);
  }
});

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

test("normalized unique IDs enable proposals and fallback or duplicated IDs stay read-only", () => {
  assert.equal(queue([item]).items[0].amountMinor, 325);
  assert.equal(queue([item]).items[0].canPropose, true);
  assert.ok(queue([item, item]).items.every((row) => !row.canPropose));
  assert.equal(queue([[...item.slice(0, 5), "Sample tab:21"]]).items[0].canPropose, false);
});

test("evidence links require matching row values, known destinations and transaction ID", () => {
  const [safe] = queue([item], [[...item, internalLink, mailLink]]).items;
  assert.equal(safe.sourceUrl, internalLink);
  assert.equal(safe.emailUrl, mailLink);
  const [mismatch] = queue([item], [[item[0], "Another shop", ...item.slice(2), internalLink, mailLink]]).items;
  assert.equal(mismatch.sourceUrl, undefined);
  assert.equal(mismatch.emailUrl, undefined);
  const [bad] = queue([item], [[...item, internalLink.replace("test-sheet", "another-sheet"), mailLink + "2"]]).items;
  assert.equal(bad.sourceUrl, undefined);
  assert.equal(bad.emailUrl, undefined);
});

test("only the latest owner decision on the exact current snapshot classifies the row", () => {
  const current = queue([item]);
  const snapshot = { dateSerial: 45675, merchant: "Sample shop", amountMinor: 325, alertStatus: "Charge alert", reason: "Uncategorized" };
  const entry = (owner: string, amountMinor: number, day: string, decision = "defer") => [
    `sample-operation-${day}`, item[5], decision, "Sample note", `2025-01-${day}T00:00:00.000Z`, owner,
    JSON.stringify({ ...snapshot, amountMinor }),
  ];
  const owner = "sample-owner";
  const older = entry(owner, 325, "02");
  const recorded = attachReviewDecisions(current, [reviewDecisionHeader, entry("other", 325, "03", "edit"), older], owner);
  assert.deepEqual(recorded.items[0].recordedDecision, {
    decision: "defer", note: "Sample note", decidedAt: "2025-01-02T00:00:00.000Z",
  });
  assert.equal(recorded.items[0].latestDecisionOperationId, "sample-operation-02");
  assert.equal(recorded.decisionHistory, "available");
  const changed = attachReviewDecisions(current, [reviewDecisionHeader, entry(owner, 600, "04"), older], owner);
  assert.equal(changed.items[0].recordedDecision, undefined);
  assert.equal(changed.items[0].latestDecisionOperationId, "sample-operation-04");
  const empty = attachReviewDecisions(current, [reviewDecisionHeader, entry("other", 325, "03")], owner);
  assert.equal(empty.items[0].latestDecisionOperationId, "");
  assert.equal(attachReviewDecisions(current, [["Wrong header"]], owner).decisionHistory, "unavailable");
  assert.equal(current.items[0].latestDecisionOperationId, undefined);

  const newer = ["sample-operation-new", ...older.slice(1)];
  newer[3] = "";
  const tied = attachReviewDecisions(current, [reviewDecisionHeader, older, newer], owner);
  assert.equal(tied.items[0].latestDecisionOperationId, "sample-operation-new");
  assert.equal(tied.items[0].recordedDecision?.note, "");
});
