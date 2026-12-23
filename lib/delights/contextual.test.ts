import assert from "node:assert/strict";
import test from "node:test";
import { createReceiptTracker } from "./contextual/receipts";
import { motionAllowed } from "./shared/motion";

test("confirmed delight receipts are deduplicated and bounded", () => {
  const accept = createReceiptTracker(2);
  assert.equal(accept("a"), true);
  assert.equal(accept("a"), false);
  assert.equal(accept("b"), true);
  assert.equal(accept("c"), true);
  assert.equal(accept("c"), false);
  assert.equal(accept("a"), true);
});

test("animated delights respect visibility and reduced motion", () => {
  assert.equal(motionAllowed(false, false), true);
  assert.equal(motionAllowed(false, true), false);
  assert.equal(motionAllowed(true, false), false);
  assert.equal(motionAllowed(true, true), false);
});
