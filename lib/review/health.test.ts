import test from "node:test";
import assert from "node:assert/strict";
import { healthHeader, syncHealth } from "./health";

test("import, Gmail retry and independent nightly review retain separate outcomes", () => {
  const now = Date.UTC(2027, 0, 1);
  const history = [["Status", "Started UTC", "Updated UTC"], ["COMPLETE", "", new Date(now).toISOString()]];
  const rows = [healthHeader, [now, now, now, "complete", "complete", true]];
  assert.deepEqual(syncHealth(rows, history, now).warnings, []);
  assert.match(syncHealth([], [], now).warnings.join(), /unknown/);
  assert.match(syncHealth(rows, history, now + 27 * 3600000).warnings.join(), /stale/);
  const failure = syncHealth([healthHeader, [now, now-100, now-100, "failed", "failed", true]], history, now);
  assert.equal(failure.success, now - 100);
  assert.equal(failure.warnings.length, 2);
  history[1][0] = "FAILED";
  assert.match(syncHealth(rows, history, now).warnings.join(), /Nightly review failed/);
});

test("a bad timestamp or a simultaneous failure cannot hide behind the last success", () => {
  const now = Date.UTC(2027, 0, 1);
  const stamp = new Date(now).toISOString();
  const history = [["Status", "Started UTC", "Updated UTC"], ["COMPLETE", "", stamp]];
  const rows = [healthHeader, [now, now, now, "complete", "complete", true]];
  const warnings = (updated: string) => syncHealth(rows, [...history, ["FAILED", "", updated]], now).warnings.join();
  assert.match(warnings(""), /Nightly review status unknown/);
  assert.match(warnings(new Date(now + 120_000).toISOString()), /unknown/);
  assert.match(warnings(stamp), /Nightly review failed/);
  assert.deepEqual(syncHealth(rows, [...history, []], now).warnings, []);
});
