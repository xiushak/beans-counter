import assert from "node:assert/strict";
import test from "node:test";
import { subscriptionCosts } from "./subscription-costs";
import { linkedTransactions } from "./matching";

function charge(date: string, amountMinor: number, status = "Posted") {
  return { key: date, id: date, merchant: "Sample", date, timeEt: undefined,
    amountMinor, card: "Sample card", status, type: amountMinor < 0 ? "Credit" : "Charge" };
}

test("subscription history totals linked charges and signed credits by month, retaining overrides", () => {
  const transactions = [
    charge("2026-01-01", 500), charge("2026-03-01", 800), charge("2026-03-02", -200, "Pending refund"),
    charge("2026-02-01", 600), charge("2026-03-23", 950), charge("2026-04-01", 999),
    charge("2026-03-11", 900, "Temporary hold"), charge("2026-04-13", -10, "Reversed"),
    charge("2026-04-10", 700, "Failed"), charge("2026-03-12", -100, "Declined"),
  ];
  const links = [{ id: "2026-03-23", linked: false, service: "sample", row: 2 }];
  const linked = linkedTransactions({ transactions, links }, "Sample");
  const costs = subscriptionCosts(linked, "2026-03-31", "Monthly");
  assert(costs);
  assert.equal(costs.net, 1700);
  assert.equal(costs.charges, 1900);
  assert.equal(costs.count, 3);
  assert.deepEqual(costs.months.map(m => m.net), [600, 600, 500]);
  assert.deepEqual(costs.changes.map(row => row.delta), [200, 100]);
  assert.equal(costs.latestChange?.annual, 2400);
});

test("a lower estimated renewal shows the annual difference only for a known frequency", () => {
  const linked = [charge("2026-06-10", 1000), charge("2026-07-10", 900, "Unverified")];
  const costs = subscriptionCosts(linked, "2026-08-15", "Quarterly");
  assert.equal(costs?.estimates, 1);
  assert.equal(costs?.latestChange?.annual, -400);
  assert.equal(subscriptionCosts(linked, "2026-08-15", "Unknown")?.latestChange?.annual, null);
  assert.equal(subscriptionCosts([...linked, charge("2026-08-10", 900)], "2026-08-15", "Quarterly")?.latestChange, undefined);
});

test("avoid price claims for same-day charges and exclude invalid or future activity", () => {
  const linked = [charge("2026-06-10", 1000), charge("2026-07-10", 900), charge("2026-07-10", 300),
    charge("2026-08-10", 1100), charge("2026-08-12", 0), charge("2026-08-13", 200, "Cancelled"),
    charge("2026-08-13", -100, "Reversed"), charge("2026-09-10", 700)];
  const costs = subscriptionCosts(linked, "2026-08-15", "Monthly");
  assert.deepEqual(costs?.changes, []);
  assert.equal(costs?.net, 3300);
  assert.equal(subscriptionCosts([], "2026-08-15", "Monthly")?.months.length, 0);
});
