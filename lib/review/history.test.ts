import test from "node:test";
import assert from "node:assert/strict";
import { reviewHistory, runHeader } from "./history";

test("orders review attempts by update, keeps zero separate from missing and excludes free text", () => {
  const now = Date.UTC(2026, 10, 3);
  const history = reviewHistory([runHeader, [], ["COMPLETE", "", "2026-11-01T00:00:00Z"],
    ["ERROR", "2026-11-02 01:02:00", "2026-11-02T01:03:20Z", "private", "", "0", 2, -1],
    ["STARTED", "2026-11-05T00:00:00Z", ""]], now);
  assert.equal(history?.completed, 1);
  assert.equal(history?.failed, 1);
  assert.equal(history?.runs.length, 3);
  const latest = history?.runs[0];
  assert.equal(latest?.seconds, 80);
  assert.equal(latest?.categories, 0);
  assert.equal(latest?.venmo, 2);
  assert.equal(latest?.refunds, undefined);
  assert.equal(history?.runs[2].started, undefined);
  assert.equal(JSON.stringify(history).includes("private"), false);
  assert.equal(reviewHistory([], now), undefined);
});

test("reversed clocks never produce negative durations and truncation is explicit", () => {
  const rows = Array(1000).fill(["COMPLETE", "2026-11-03T00:00:00Z", "2026-11-02T00:00:00Z"]);
  const result = reviewHistory([runHeader, ...rows], Date.UTC(2026, 11, 1));
  assert.equal(result?.limited, true);
  assert.equal(result?.runs[0].seconds, undefined);
});
