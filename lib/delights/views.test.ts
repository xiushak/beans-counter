import assert from "node:assert/strict";
import test from "node:test";
import { entriesFor, estimate, isUpcoming, plantGrowth, type Bill } from "./subscriptions/views/model";

const today = "2026-12-23";
function bill(key: number, changes: Partial<Bill> = {}): Bill {
  return { key, name: "Sample " + key, direction: "Money out", amount: 2500, frequency: "Monthly",
    nextDate: today, cashAccount: "Checking", card: "", included: true, notes: "", status: "", ...changes };
}

test("clothesline sorts by the recorded next date then row, preserving ties without projecting stale dates", () => {
  const bills = [bill(8, { nextDate: "2027-01-01" }), bill(3), bill(2), bill(4, { nextDate: null }),
    bill(5, { included: false }), bill(6, { nextDate: "2026-12-22" }), bill(7, { direction: "" })];
  assert.deepEqual(entriesFor(bills, "line", today).map(b => b.key), [2, 3, 8]);
  assert.equal(bills[0].key, 8);
  assert.deepEqual(entriesFor([], "line", today), []);
});

test("conveyor includes upcoming income and one-offs while the garden needs recurring expenses", () => {
  const income = bill(1, { direction: "Money in" });
  const bills = [income, bill(2, { frequency: "Once" }), bill(3, { nextDate: null }),
    bill(4, { frequency: "Yearly" }), bill(5, { frequency: "" }), bill(6, { included: false })];
  assert.equal(isUpcoming(income, today), true);
  assert.deepEqual(entriesFor(bills, "belt", today).map(b => b.key), [1, 2, 4, 5]);
  assert.deepEqual(entriesFor(bills, "garden", today).map(b => b.key), [4, 3]);
  assert.deepEqual(entriesFor([income], "line", today), []);
});

test("a missing estimate is not a zero", () => {
  assert.equal(estimate(bill(1, { amount: null })), "Variable");
  assert.equal(estimate(bill(2, { amount: 0 })), "$0.00");
  assert.equal(estimate(bill(3)), "$25.00");
});

test("growth measures observed charge span only and needs two distinct dates", () => {
  const charge = (date: string) => ({ type: "Charge", date });
  assert.equal(plantGrowth([], today), "unknown");
  assert.equal(plantGrowth([charge(today), charge(today), charge("2027-01-01"),
    { type: "Refund", date: "2024-01-01" }], today), "unknown");
  assert.equal(plantGrowth([charge(today), charge("2026-12-01")], today), "sprout");
  assert.equal(plantGrowth([charge(today), charge("2026-07-01")], today), "leafy");
  assert.equal(plantGrowth([charge("2025-12-23"), charge(today)], today), "mature");
});

test("conveyor advances recurring deposits and skips expired one-offs without changing source dates", () => {
  const pay = bill(7, { direction: "Money in", frequency: "Every 2 weeks", nextDate: "2026-12-25" });
  const bills = [pay, { ...pay, key: 8, frequency: "Once" }, { ...pay, key: 9, included: false }];
  assert.deepEqual(entriesFor(bills, "belt", "2026-12-26").map(row => row.nextDate), ["2027-01-08"]);
  assert.equal(pay.nextDate, "2026-12-25");
});

test("conveyor skips settled checking plans and preserves original month end", () => {
  const rent = bill(10, { name: "Rent", nextDate: "2026-01-31" });
  const paid = [{ day: "2026-02-27", name: "Rent", amount: -2500 }];
  assert.equal(entriesFor([rent], "belt", "2026-02-28", paid)[0].nextDate, "2026-03-31");
  assert.equal(entriesFor([{ ...rent, frequency: "Once", nextDate: "2026-02-28" }], "belt", "2026-02-28", paid).length, 0);
});
