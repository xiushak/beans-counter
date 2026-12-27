import assert from "node:assert/strict";
import test from "node:test";
import { activityGap } from "./coverage";

test("coverage considers month edges, internal gaps and only closed months", () => {
  const gap = (...days: string[]) => activityGap("2024-02", days.map(day => "2024-02-" + day), "2024-03-01");
  assert.equal(gap(), 29);
  assert.equal(gap("15"), 14);
  assert.equal(gap("01", "16", "29"), 14);
  assert.equal(gap("14", "16"), 0);
  assert.equal(activityGap("2024-02", [], "2024-02-29"), 0);
});
