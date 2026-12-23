import assert from "node:assert/strict";
import test from "node:test";
import { parseWorkbookEdit } from "../workbook/schema";
import { transactionFixture } from "../transactions/fixtures";
import { readSubscriptions, RECURRING_HEADERS, SCHEDULE_HEADERS } from "./data";
import { linkedTransactions } from "./matching";
import { linkTab, parseLinks, planSubscription, transactionChoices } from "./subscriptions";

const revision = "a".repeat(64);
const raw = [SCHEDULE_HEADERS, ["Water", "Outflow", 29, "Monthly", "", "", "", true, "=status"]];
const transactions = transactionChoices(transactionFixture, () => false, true);
const data = {
  ...readSubscriptions([raw, [RECURRING_HEADERS, ["Music"]]]),
  links: [], transactions, revision, prepared: true,
};
const add = { action: "add", name: "Music", expectedRevision: revision, amount: null,
  frequency: "Monthly", nextDate: "", direction: "Outflow", account: "" } as const;

test("merchant matching includes different amounts and respects explicit overrides", () => {
  const matches = linkedTransactions(data, " neighborhood market ");
  assert.deepEqual(matches.map(t => t.amountMinor), [-900, -2000, 10000]);
  const links = [
    { service: "neighborhood market", id: matches[0].id, linked: false, row: 2 },
    { service: "neighborhood market", id: transactions[0].id, linked: true, row: 3 },
  ];
  assert.deepEqual(linkedTransactions({ transactions, links }, "Neighborhood Market"),
    [transactions[0], ...matches.slice(1)]);
});

test("confirmation fills an empty schedule row and rejects duplicates and stale saves", () => {
  const state = { raw, data };
  const result = planSubscription(state, add, 10, 11);
  assert.equal(result.requests.length, 1);
  assert.match(JSON.stringify(result.requests), /"rowIndex":7/);
  assert.throws(() => planSubscription(state, { ...add, name: "water" }, 10, 11));
  assert.throws(() => planSubscription(state, { ...add, expectedRevision: "" }, 10, 11));
});

test("deletion only clears schedule inputs, preserving status formulas and evidence", () => {
  const change = { action: "delete", name: "Water", key: 0, expectedRevision: revision } as const;
  const { requests } = planSubscription({ raw, data }, change, 10, 11);
  assert.deepEqual(requests.map(r => {
    const { start, rows } = JSON.parse(JSON.stringify(r.updateCells));
    return [start.sheetId, start.rowIndex, start.columnIndex, rows[0].values.length];
  }), [[10, 6, 0, 8], [10, 6, 9, 1]]);
  assert.throws(() => planSubscription({ raw, data }, { ...change, key: 1 }, 10, 11));
});

test("validates variable estimates, dates and transaction identities", () => {
  const parse = (payload: unknown) => parseWorkbookEdit({ requestId: "00000000-0000-4000-8000-000000000001",
    type: "subscription.change", payload });
  assert.ok(parse(add));
  assert.equal(parse({ ...add, amount: -1 }), null);
  assert.equal(parse({ ...add, nextDate: "2026-02-30" }), null);
  const change = { action: "link", name: "Music", expectedRevision: revision, transactionId: "abc123abc123" } as const;
  assert.ok(parse(change));
  assert.throws(() => planSubscription({ raw, data }, change, 10, 11));
  const row = ["Music", change.transactionId, true];
  assert.throws(() => parseLinks([linkTab.headers, row, row]));
  const linked = planSubscription({ raw, data }, { ...change, transactionId: transactions[0].id }, 10, 11);
  assert.match(JSON.stringify(linked.requests), /"sheetId":11/);
});
