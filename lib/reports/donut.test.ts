import assert from "node:assert/strict";
import test from "node:test";
import { spendingSlices } from "./donut";

const items = (...values: number[]) => values.map((amountMinor, i) => ({ key: String(i), label: String(i), amountMinor }));

test("collects multiple shares below 3% while preserving the exact total", () => {
  const rows = spendingSlices(items(1, 94, 3, 2), 100);
  assert.deepEqual(rows.map(row => row.amountMinor), [94, 3, 3]);
  assert.deepEqual(rows[2].children.map(row => row.amountMinor), [2, 1]);
  assert.equal(rows[2].start, .97);
  assert.equal(spendingSlices(items(99, 1), 100)[1].label, "1");
});

test("negative and zero totals keep the list without invalid slices", () => {
  for (const total of [-1, 0, 5]) {
    const rows = spendingSlices(items(10, total - 10), total);
    assert.deepEqual(rows.map(row => row.share), [null, null]);
  }
  assert.equal(spendingSlices(items(12), 12)[0].share, 1);
});

test("custom thresholds exclude the boundary and zero disables grouping", () => {
  const values = items(88, 5, 4, 3);
  assert.deepEqual(spendingSlices(values, 100, 5).map(row => row.amountMinor), [88, 5, 7]);
  assert.equal(spendingSlices(values, 100, 0).length, 4);
});
