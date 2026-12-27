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
