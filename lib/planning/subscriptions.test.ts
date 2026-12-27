import assert from "node:assert/strict";
import test from "node:test";
import { updateRow } from "../workbook/sheets";
import { parseWorkbookEdit } from "../workbook/schema";
import { transactionFixture } from "../transactions/fixtures";
import { readSubscriptions, RECURRING_HEADERS, SCHEDULE_HEADERS } from "./data";
import { suggestedFrequency } from "./schedule";
import { linkedTransactions, merchantService, serviceKey } from "./matching";
import { dismissalTab, parseDismissals, linkTab, parseLinks, planSubscription, transactionChoices } from "./subscriptions";

const revision = "a".repeat(64);
const raw = [SCHEDULE_HEADERS, ["Water", "Outflow", 29, "Monthly", "", "", "", true, "=status"]];
const transactions = transactionChoices(transactionFixture, () => false, true);
const data = {
  ...readSubscriptions([raw, [RECURRING_HEADERS, ["Music"]]]),
  cards: ["Sample card"], dismissals: [], canDismiss: true, links: [], transactions, revision, prepared: true,
};
const add = { action: "add", name: "Music", expectedRevision: revision, amount: 1000,
  frequency: "Monthly", nextDate: "2027-01-01", direction: "Money out", account: "Checking", card: "" } as const;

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

test("validates forecast fields, dates and transaction identities", () => {
  const parse = (payload: unknown) => parseWorkbookEdit({ requestId: "00000000-0000-4000-8000-000000000001",
    type: "subscription.change", payload });
  assert.ok(parse(add));
  for (const invalid of [{ amount: null }, { amount: 0 }, { direction: "Outflow" }, { frequency: "Monthly pattern" },
    { account: "Credit card" }, { account: "Card" }, { card: "Sample card" }, { nextDate: "" }, { name: "=Music" }]) {
    assert.equal(parse({ ...add, ...invalid }), null);
  }
  const card = { ...add, account: "Card", card: "Sample card" } as const;
  assert.ok(parse(card));
  assert.equal(parse({ ...card, card: "=Sample card" }), null);
  assert.ok(parse({ action: "dismiss", reason: "No longer relevant", name: "=Music", expectedRevision: revision }));
  assert.match(JSON.stringify(planSubscription({ raw, data }, card, 10, 11).requests), /Sample card/);
  assert.throws(() => planSubscription({ raw, data }, { ...card, card: "Unknown" }, 10, 11));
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

test("schedule options follow workbook validations and normalize only known cadence evidence", () => {
  assert.equal(suggestedFrequency("Monthly pattern"), "Monthly");
  assert.equal(suggestedFrequency("Historical monthly charges"), "Monthly");
  assert.equal(suggestedFrequency("12-month plan"), "Yearly");
  assert.equal(suggestedFrequency("Every 2 weeks"), "Every 2 weeks");
  assert.equal(suggestedFrequency("Unverified"), "");
});

test("merchant patterns and schedule aliases preserve explicit exclusions", () => {
  assert.equal(merchantService("TEST*UBER ONE"), "uber one");
  assert.equal(merchantService("OPENAI *TEST"), serviceKey("OpenAI ChatGPT Plus"));
  assert.equal(merchantService("Google One AI Plus"), "google ai plus (google one)");
  assert.equal(merchantService("Uber rides"), undefined);
  const charge = { ...transactions[0], type: "Charge", merchant: "Spotify *example" };
  const sample = { transactions: [charge, { ...charge, type: "Credit", id: "credit" }], links: [] };
  assert.deepEqual(linkedTransactions(sample, "Spotify USA"), [charge]);
  const links = parseLinks([linkTab.headers, ["Spotify USA", "12345678abcd", false]]);
  assert.deepEqual(linkedTransactions({ transactions: [{ ...charge, id: "12345678abcd" }], links }, "Spotify"), []);
});

test("dismissals use service identity and can be restored after evidence disappears", () => {
  const state = { raw, data, dismissalId: 12 };
  const change = { action: "dismiss", reason: "No longer relevant", name: "Music", expectedRevision: revision } as const;
  const parse = (payload: unknown) => parseWorkbookEdit({ requestId: "00000000-0000-4000-8000-000000000001",
    type: "subscription.change", payload });
  assert.ok(parse(change));
  assert.ok(parse({ ...change, reason: "Not a recurring charge" }));
  assert.equal(parse({ ...change, reason: "Other" }), null);
  const result = planSubscription(state, change, 10, 11);
  assert.deepEqual(result.requests, [updateRow(12, 2, 1, ["Music", change.reason])]);
  assert.throws(() => planSubscription(state, { ...change, expectedRevision: "b".repeat(64) }, 10, 11));
  assert.throws(() => planSubscription(state, { ...change, name: "Unknown" }, 10, 11));
  assert.throws(() => planSubscription({ raw, data }, change, 10, 11));
  const row = [" MUSIC ", change.reason];
  const dismissals = parseDismissals([dismissalTab.headers, [], row]);
  assert.equal(dismissals[0].row, 3);
  assert.throws(() => parseDismissals([dismissalTab.headers, row, ["Music", change.reason]]));
  assert.throws(() => parseDismissals([dismissalTab.headers, ["Music", "Other"]]));
  const saved = { ...state, data: { ...data, dismissals } };
  assert.throws(() => planSubscription(saved, change, 10, 11));
  const restore = { action: "restore", name: "Music", expectedRevision: revision } as const;
  assert.ok(parse(restore));
  assert.throws(() => planSubscription(state, restore, 10, 11));
  const restored = planSubscription({ ...saved, data: { ...saved.data, detected: [] } }, restore, 10, 11);
  assert.match(restored.audit[1], /No longer relevant/);
  assert.deepEqual(restored.requests, [updateRow(12, 3, 1, ["", ""])]);
});
