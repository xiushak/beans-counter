import assert from "node:assert/strict";
import test from "node:test";
import { assignBreakdownColors } from "./breakdown-colors";

const keys = Array.from({ length: 24 }, (_, index) => JSON.stringify(["Example bank", String(1000 + index)]));

test("cards with different endings receive unique colors, including beyond the base palette", () => {
  const colors = assignBreakdownColors(keys);
  assert.equal(colors.size, keys.length);
  assert.equal(new Set(colors.values()).size, keys.length);
  for (const key of keys) assert.ok(colors.get(key));
});

test("spending order and repeated keys do not change color assignments", () => {
  assert.deepEqual(assignBreakdownColors([...keys].reverse().concat(keys[0])), assignBreakdownColors(keys));
  assert.equal(assignBreakdownColors([]).size, 0);
});
