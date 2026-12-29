import assert from "node:assert/strict";
import test from "node:test";
import { transactionTimestamp } from "./timestamp";

test("Eastern times convert across midnight and follow daylight saving", () => {
  const winter = transactionTimestamp("2026-01-01", "01:15", "America/Los_Angeles");
  assert.match(winter.label, /Dec 31, 2025.*10:15 PM PST/);
  assert.equal(winter.dateTime, "2026-01-01T06:15:00.000Z");
  assert.equal(transactionTimestamp("2026-07-01", "01:15:22", "UTC").dateTime, "2026-07-01T05:15:22.000Z");
});

test("preserves dates and Eastern readings with no unique instant", () => {
  assert.equal(transactionTimestamp("2026-01-01", undefined, "UTC").label, "Jan 1, 2026");
  assert.match(transactionTimestamp("2026-11-01", "01:30", "UTC").label, /1:30 AM ET$/);
  assert.match(transactionTimestamp("2026-03-08", "02:30", "UTC").label, /2:30 AM ET$/);
});

test("numeric dates and 24-hour clocks respect the selected local day", () => {
  assert.equal(transactionTimestamp("2026-01-01", "03:05", "America/Los_Angeles", "international", true).label, "01/01/2026 · 00:05 PST");
  assert.equal(transactionTimestamp("2026-01-01", "01:05", "America/Los_Angeles", "us", true).label, "12/31/2025 · 22:05 PST");
  assert.equal(transactionTimestamp("2026-02-28", undefined, "UTC", "international").label, "28/02/2026");
});
