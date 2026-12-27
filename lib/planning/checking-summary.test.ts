import assert from "node:assert/strict";
import test from "node:test";
import { checkingSummary } from "./checking-summary";

test("posted withdrawals reconcile and only recognized income funds the surplus", () => {
  const entries = ["Chase Sapphire Autopay", "Rent", "Venmo payment", "Savings transfer", "Withdrawal"]
    .map((name, i) => ({ name, amount: -(i + 1) * 100 }));
  const receipts = ["Venmo cashout", "Reimbursement", "Deposit", "Savings transfer"].map(name => ({ name, amount: 500 }));
  const result = checkingSummary([...entries, ...receipts, { name: "Payroll", amount: 2000 }], 2100);
  assert.deepEqual(result.breakdown.map(row => row.value), [100, 200, 300, 400, 500]);
  assert.equal(result.income, 2000);
  assert.equal(result.surplus, -100);
  assert.equal(checkingSummary(receipts, 50).surplus, null);
  assert.equal(checkingSummary([{ name: "Salary", amount: 50 }]).surplus, null);
  assert.equal(checkingSummary([{ name: "Paycheck", amount: 50 }], 50).surplus, 0);
});
