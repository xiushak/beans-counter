import { test } from "node:test";
import assert from "node:assert/strict";
import { auditEvents, transactionEvents } from "./timeline";

const header = ["Type", "Applied At", "Actor", "State", "Result", "Target", "Before", "After"];
const at = "2026-12-03T01:00:00.000Z";
const entry = (type: string, target: string, value = "") => [type, at, "private", "completed", "", target, "", value];

test("timeline matches complete exact targets and settlement membership, without exposing raw values", () => {
  const events = auditEvents([header,
    entry("transaction.memo.set", "abc", "private"),
    entry("transaction.memo.set", "abcdef"),
    entry("transaction.correct", "2026-12/id"),
    entry("transaction.correct", "2026-12/another"),
    entry("transaction.settle", '["abc","xyz"]'),
    entry("transaction.settle", '["abcdef"]'),
    entry("merchant.rule.add", "abc"),
    ["transaction.deletion.set", at, "", "failed", "", "abc", "", "true"],
    entry("transaction.payment.set", "abc", '[1234,"Settled"]'),
  ], "abc", "2026-12/id");
  assert.deepEqual(events?.map(e => e.title), [
    "Memo updated", "Transaction corrected", "Payment marked settled", "Payment updated to $12.34",
  ]);
  assert.equal(events?.[0].day, "2026-12-02");
  assert.equal(JSON.stringify(events).includes("private"), false);
  assert.equal(auditEvents([], "abc"), undefined);
  assert.equal(auditEvents([header]), undefined);
});

test("credit timeline places the linked purchase first and preserves signs", () => {
  const events = transactionEvents({ date: "2026-12-02", key: "credit", amountMinor: -500, merchant: "Cafe",
    type: "Credit", card: "Rewards", sources: [],
    refundLinks: [{ relation: "Original purchase", confidence: "High confidence",
      transaction: { date: "2026-12-01", key: "charge", amountMinor: 1200, merchant: "Cafe" } }],
    auditEvents: [{ day: "2026-12-04", title: "Refund match updated" }] });
  assert.deepEqual(events.map(e => e.amount), [1200, -500, undefined]);
});
