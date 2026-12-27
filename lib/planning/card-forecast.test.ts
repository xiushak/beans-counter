import assert from "node:assert/strict";
import test from "node:test";
import { cardReserves } from "./card-forecast";

test("reserve only observed charges since last attributable payment and avoid scheduled payoffs", () => {
  const payment = { name: "Chase card payment", amount: -10000, day: "2026-12-10" };
  const charge = { key: "sample", label: "Test", cardLabel: "Chase Sample", date: "2026-12-11", amountMinor: 1234 };
  const reserve = (charges = [charge], plans: typeof payment[] = []) =>
    cardReserves(charges, [payment], plans, "2026-12-26", "2027-01-24");
  assert.deepEqual(reserve().map(row => [row.day, row.amount]), [["2027-01-10", -1234]]);
  assert.deepEqual(reserve([{ ...charge, date: "2026-12-08" }]), []);
  assert.deepEqual(reserve([charge, { ...charge, cardLabel: "Chase Second" }]), []);
  assert.deepEqual(reserve([charge], [{ ...payment, day: "2027-01-10" }]), []);
});
