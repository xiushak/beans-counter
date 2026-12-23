import assert from "node:assert/strict";
import test from "node:test";
import {
  canInterrupt, idlePose, localDateKey, nextAfterReaction, nextIdleCheckMs, petPose,
  portraitConfig, reactionConfig, reactionForActivity, shouldMorningStretch,
} from "./portrait/reactions";

test("genuine nap interruption wins over temporary reactions", () => {
  assert.equal(canInterrupt("sleeping", "napInterrupted"), true);
  assert.equal(canInterrupt("napInterrupted", "pet"), false);
  assert.equal(canInterrupt("napInterrupted", "sleeping"), false);
  assert.equal(canInterrupt("pet", "demands"), false);
  assert.equal(canInterrupt("demands", "pet"), true);
});
test("idle transition yawns just before three minute nap", () => {
  const at = 1000;
  const yawnAt = at + portraitConfig.napDelayMs - reactionConfig.yawn.durationMs;
  assert.equal(nextIdleCheckMs(at, yawnAt - 199), 199);
  assert.equal(nextIdleCheckMs(at, yawnAt), 0);
  assert.equal(nextAfterReaction("yawn"), "sleeping");
  assert.equal(reactionForActivity("yawn"), "rest");
  assert.equal(reactionForActivity("sleeping"), "napInterrupted");
  assert.equal(nextAfterReaction("napInterrupted"), "rest");
  assert.equal(reactionForActivity("napInterrupted"), undefined);
});
test("pet count retains every third flop, belly swat and tenth loaf", () => {
  assert.equal(petPose(1, "rest"), "pet");
  assert.equal(petPose(3, "rest"), "flop");
  assert.equal(petPose(4, "flop"), "swat");
  assert.equal(petPose(10, "flop"), "loaf");
  assert.equal(petPose(5, "blep"), "blep");
});
test("idle odds produce the rare blep, grooming and demands", () => {
  assert.equal(idlePose(() => 0), "blep");
  assert.equal(idlePose(() => .05), "grooming");
  assert.equal(idlePose(() => .20), "demands");
  assert.equal(idlePose(() => .99), undefined);
});
test("morning stretch is based on local calendar and only once per day", () => {
  const first = new Date(2026, 11, 23, 8);
  assert.equal(localDateKey(first), "2026-12-23");
  assert.equal(shouldMorningStretch(first, null), true);
  assert.equal(shouldMorningStretch(first, "2026-12-23"), false);
  assert.equal(shouldMorningStretch(new Date(2026, 11, 24, 8), "2026-12-23"), true);
  assert.equal(shouldMorningStretch(new Date(2026, 11, 23, 17), null), false);
});
