import assert from "node:assert/strict";
import test from "node:test";
import { historyScene, receiptScene, scheduleScene } from "./subscriptions/office-scenes";

const bill = { name: "Music", direction: "Money out", frequency: "Monthly", amount: 1125, card: "Test" };

test("only matching subscription save receipts unlock the appropriate scene", () => {
  const receipt = { id: "request" };
  assert.equal(receiptScene(undefined, receipt.id, "add", true), undefined);
  assert.equal(receiptScene(receipt, "another", "add", true), undefined);
  assert.equal(receiptScene({ id: "" }, "", "add", false), undefined);
  assert.equal(receiptScene(receipt, receipt.id, "add", true), "confirmedCharge");
  assert.equal(receiptScene(receipt, receipt.id, "add", false), "addedEntry");
  assert.equal(receiptScene(receipt, receipt.id, "unlink", false), "unlinkedCharge");
  for (const action of ["restore", "link", "delete", "dismiss"] as const) {
    assert.equal(receiptScene(receipt, receipt.id, action, false), undefined);
  }
});

test("schedule dialogue distinguishes cadence, date evidence and direction", () => {
  const annual = { ...bill, frequency: "Yearly" };
  const income = { ...bill, direction: "Money in" };
  assert.equal(scheduleScene(bill), "monthlyBill");
  assert.equal(scheduleScene({ ...bill, amount: null }), "variableBill");
  assert.equal(scheduleScene(bill, { daysAway: 0, sameDayCount: 2 }), "busyDate");
  assert.equal(scheduleScene(bill, { longStanding: true }), "oldFriend");
  assert.equal(scheduleScene(annual, { daysAway: null }), "yearlyBill");
  assert.equal(scheduleScene(annual, { daysAway: 30 }), "annualSoon");
  assert.equal(scheduleScene(annual, { daysAway: 31 }), "yearlyBill");
  assert.equal(scheduleScene(income, { daysAway: 7 }), "payday");
  for (const daysAway of [-1, 8, null, undefined]) {
    assert.equal(scheduleScene(income, { daysAway, sameDayCount: 3 }), "ledger");
  }
});

test("price reaction requires a comparable run of monthly charges on the scheduled card", () => {
  const charge = { type: "Charge", merchant: bill.name, card: bill.card, amountMinor: 999 };
  const recent = { ...charge, amountMinor: bill.amount, date: "2026-04-10" };
  const previous = { ...charge, date: "2026-03-10" };
  const earlier = { ...charge, date: "2026-02-10" };
  const linked = [recent, previous, earlier];
  assert.equal(historyScene([bill], bill.name, linked), "moreBeans");
  assert.equal(historyScene([bill], bill.name, linked.slice(0, 2)), "archives");
  assert.equal(historyScene([bill, bill], bill.name, linked), "archives");
  assert.equal(historyScene([{ ...bill, amount: null }], bill.name, linked), "archives");
  for (const change of [{ type: "Refund" }, { merchant: "Alias" }, { card: "Other" },
    { date: "2026-04-09" }, { amountMinor: 850 }]) {
    assert.equal(historyScene([bill], bill.name, [recent, { ...previous, ...change }, earlier]), "archives");
  }
});
