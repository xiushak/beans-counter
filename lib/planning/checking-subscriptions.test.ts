import assert from "node:assert/strict";
import test from "node:test";
import { parseWorkbookEdit } from "../workbook/schema";
import { updateRow } from "../workbook/sheets";
import { TRANSACTION_HEADER } from "../transactions/data";
import { checkingDebits } from "../transactions/checking";
import { ACTIVITY_HEADERS } from "./cash-flow";
import { canStartSubscription, nextPayment, withCheckingSuggestions } from "./checking-subscriptions";
import { readSubscriptions, RECURRING_HEADERS, SCHEDULE_HEADERS } from "./data";
import { linkedTransactions } from "./matching";
import { subscriptionCosts } from "./subscription-costs";
import { checkingChoices, linkTab, parseLinks, planSubscription, subscriptionState } from "./subscriptions";

const today = "2027-03-31";
const serial = (day: string) => Date.parse(day) / 86400000 + 25569;
function debit(day: string, value: number, id: string, name = "Verizon", status = "Posted") {
  return [serial(day), name, -value, status, "Confirmation WFsample-" + id + " | sample"];
}
const bills = [debit("2027-01-31", 45, "1"), debit("2027-02-28", 45, "2"), debit(today, 47, "3")];
const { transactions } = checkingChoices([ACTIVITY_HEADERS, ...bills], today);
const last = transactions[2];
const revision = "c".repeat(64);
const raw = [SCHEDULE_HEADERS];
const data = {
  ...readSubscriptions([raw, [RECURRING_HEADERS]]), cards: [], dismissals: [], canDismiss: true,
  links: [], transactions, revision, prepared: true,
};
const add = { action: "add", name: "Wireless service", expectedRevision: revision, amount: 4700, transactionId: last.id,
  frequency: "Monthly", nextDate: "2027-04-30", direction: "Money out", account: "Checking", card: "" } as const;
const parse = (payload: unknown) => parseWorkbookEdit({ requestId: "00000000-0000-4000-8000-000000000001",
  type: "subscription.change", payload });

test("only posted direct withdrawals appear, with the same key as Transactions and one ID per payment", () => {
  const rows = [ACTIVITY_HEADERS, ...bills, bills[0], debit(today, 100, "4", "Chase card payment"),
    debit(today, 300, "5", "Savings transfer"), debit(today, 14, "6", "Venmo payment"),
    debit(today, 19, "7", "Withdrawal"), debit(today, -90, "8", "Paycheck"),
    debit(today, 25, "9", "Bill", "Planned"), debit(today, 25, "10", "Bill", "Canceled"),
    debit("2027-04-01", 12, "11")];
  const choices = checkingChoices(rows, today);
  assert.deepEqual(choices.transactions, transactions);
  assert.deepEqual(choices.transactions.map(t => t.key), checkingDebits(rows, today).map(t => t.summary.key));
  assert.equal(new Set(transactions.map(t => t.id)).size, 3);
  assert.match(last.id, /^bank-[\w-]{43}$/);
  assert.ok(canStartSubscription(last));
  assert.throws(() => checkingChoices([...rows, debit(today, 99, "3")], today));
  const duplicate = [serial(today), "Unknown bill", -50, "Posted"];
  assert.equal(checkingChoices([ACTIVITY_HEADERS, duplicate, duplicate], today).transactions.length, 0);
});

test("checking detection handles short months, rejects irregular or stale patterns and respects exclusions", () => {
  const suggestions = withCheckingSuggestions([], transactions, [], today);
  assert.equal(suggestions.length, 1);
  assert.equal(suggestions[0].frequency, "Monthly");
  assert.equal(suggestions[0].nextRenewal, "2027-04-30");
  assert.equal(suggestions[0].renewalPrice, 4700);
  assert.equal(suggestions[0].checking, true);
  assert.equal(withCheckingSuggestions(suggestions, transactions, [], today).length, 1);
  assert.deepEqual(withCheckingSuggestions([], transactions.slice(1), [], today), []);
  assert.deepEqual(withCheckingSuggestions([], transactions, [], "2027-05-10"), []);
  assert.deepEqual(withCheckingSuggestions([], transactions, parseLinks([linkTab.headers, ["Verizon", last.id, false]]), today), []);
  for (const date of ["2027-02-28", "2027-03-10"]) {
    assert.deepEqual(withCheckingSuggestions([], [...transactions.slice(0, 2), { ...last, date }], [], today), []);
  }
  assert.equal(nextPayment("2027-01-31", "Monthly", "2027-02-28"), "2027-03-31");
  assert.equal(nextPayment("2027-03-31", "Every 2 weeks", today), "2027-04-14");
});

test("linked checking history reports actual costs and price changes without treating a payoff as a renewal", () => {
  const linked = linkedTransactions(data, "Verizon");
  const costs = subscriptionCosts([...linked, { ...last, merchant: "Chase card payment" }], today, "Monthly");
  assert.equal(costs?.net, 13700);
  assert.equal(costs?.estimates, 0);
  assert.equal(costs?.latestChange?.annual, 2400);
  assert.deepEqual(costs?.months.map(m => m.net), [4700, 4500, 4500]);
  const links = parseLinks([linkTab.headers, ["Verizon", last.id, false]]);
  assert.equal(subscriptionCosts(linkedTransactions({ ...data, links }, "Verizon"), today, "Monthly")?.net, 9000);
});

test("create and link use a single plan, preserve a renamed service, and reject stale or invalid sources", () => {
  assert.deepEqual(parse(add)?.payload, add);
  const plan = planSubscription({ raw, data }, add, 10, 11);
  assert.deepEqual(plan.requests, [
    updateRow(10, 7, 1, [add.name, "Money out", 47, "Monthly", serial(add.nextDate), "Checking", "", true]),
    updateRow(11, 2, 1, [add.name, last.id, true]),
  ]);
  assert.equal(parse({ ...add, direction: "Money in" }), null);
  assert.throws(() => planSubscription({ raw, data }, { ...add, expectedRevision: "a".repeat(64) }, 10, 11));
  assert.throws(() => planSubscription({ raw, data: { ...data, transactions: [] } }, add, 10, 11));
  for (const id of ["bank-x", "venmo-" + "a".repeat(43), "bank-" + "a".repeat(44)]) {
    assert.equal(parse({ ...add, transactionId: id }), null);
    assert.throws(() => parseLinks([linkTab.headers, [add.name, id, true]]));
  }
  const links = parseLinks([linkTab.headers, [add.name, last.id, true]]);
  assert.deepEqual(linkedTransactions({ ...data, links }, add.name), [last]);
  const schedule = readSubscriptions([[SCHEDULE_HEADERS, [add.name, "Money out", 47]], [RECURRING_HEADERS]]);
  for (const action of ["link", "unlink"] as const) {
    const change = { name: add.name, action, expectedRevision: revision, transactionId: last.id };
    assert.ok(parse(change));
    assert.deepEqual(planSubscription({ raw, data: { ...data, ...schedule, links } }, change, 10, 11).requests,
      [updateRow(11, 2, 1, [add.name, last.id, action === "link"])]);
  }
});

test("subscription reads and writes share the live bank snapshot and reject a changed payment", async t => {
  const id = "example-workbook";
  const priorId = process.env.GOOGLE_SHEETS_SPREADSHEET_ID;
  const priorEnv = process.env.VERCEL_ENV;
  process.env.GOOGLE_SHEETS_SPREADSHEET_ID = id;
  delete process.env.VERCEL_ENV;
  t.after(() => {
    if (priorId === undefined) delete process.env.GOOGLE_SHEETS_SPREADSHEET_ID;
    else process.env.GOOGLE_SHEETS_SPREADSHEET_ID = priorId;
    if (priorEnv !== undefined) process.env.VERCEL_ENV = priorEnv;
  });
  let amount = 35;
  t.mock.method(globalThis, "fetch", async (url: URL) => {
    const valueRanges = url.searchParams.getAll("ranges").map(range => {
      if (range.includes("Checking Cash Flow")) return { values: [ACTIVITY_HEADERS, debit("2025-01-01", amount, "a")] };
      if (range.includes("Subscription Links")) return { values: [linkTab.headers] };
      if (range.includes("Budget Data")) return { values: [TRANSACTION_HEADER] };
      if (range.includes("Category Settings")) return { values: [] };
      return { values: [range.includes("L6:") ? RECURRING_HEADERS : SCHEDULE_HEADERS] };
    });
    return Response.json({ valueRanges });
  });
  const read = () => subscriptionState({ id, token: "fixture" }, [
    { sheetId: 11, title: linkTab.title, gridProperties: { rowCount: 5001, columnCount: 3 } },
  ]);
  const before = await read();
  const change = { ...add, expectedRevision: before.data.revision, transactionId: before.data.transactions[0].id };
  assert.equal(planSubscription(before, change, 10, 11).requests.length, 2);
  amount = 38;
  const after = await read();
  assert.equal(after.data.transactions[0].id, change.transactionId);
  assert.throws(() => planSubscription(after, change, 10, 11), /changed/);
  amount = -38;
  assert.equal((await read()).data.transactions.length, 0);
});

import { paymentMatcher } from "./matching";
import { schedulePostings } from "./subscriptions";
import { reconcile } from "./reconciliation";

test("a renamed payment teaches later debits and the forecast, never earlier ones or other accounts", () => {
  const links = parseLinks([linkTab.headers, [add.name, transactions[1].id, true]]);
  const source = { transactions, links };
  const match = paymentMatcher(source);
  assert.deepEqual(linkedTransactions(source, add.name), transactions.slice(1));
  assert.deepEqual(linkedTransactions(source, last.merchant), [transactions[0]]);
  assert.equal(match({ ...last, card: "Other" }), undefined);
  assert.equal(withCheckingSuggestions([], transactions, links, today).length, 0);
  const plan = { day: today, amount: -4700, name: add.name };
  const posted = [{ ...plan, name: last.merchant }];
  const actual = schedulePostings(posted, transactions, match);
  assert.equal(reconcile([plan], actual).replaced.size, 1);
  assert.equal(reconcile([{ ...plan, amount: -4600 }], actual).replaced.size, 0);
  assert.equal(reconcile([plan, plan], actual).replaced.size, 0);
  links.push({ id: last.id, service: add.name.toLowerCase(), row: 3, linked: false });
  assert.equal(reconcile([plan], schedulePostings(posted, transactions, paymentMatcher(source))).replaced.size, 0);
});

test("explicit links and aliases reserve a payment and an existing merchant name", () => {
  const links = parseLinks([linkTab.headers, [add.name, transactions[0].id, true]]);
  const schedule = readSubscriptions([[SCHEDULE_HEADERS, [add.name, "Money out", 47], ["Other", "Money out", 47]], [RECURRING_HEADERS]]);
  const state = { raw, data: { ...data, ...schedule, links }, expenseSheetId: 14 };
  for (const t of transactions) {
    assert.throws(() => planSubscription(state, { ...add, name: "New service", transactionId: t.id }, 10, 11), /unlink/);
    assert.throws(() => planSubscription(state, { action: "link", name: "Other", transactionId: t.id, expectedRevision: revision }, 10, 11));
  }
  assert.throws(() => planSubscription(state, { ...add, name: last.merchant, transactionId: undefined }, 10, 11), /already/);
  assert.deepEqual(planSubscription(state, { action: "unlink", name: add.name, transactionId: transactions[0].id,
    expectedRevision: revision }, 10, 11).requests, [updateRow(14, 2, 1, [add.name, transactions[0].id, false])]);
});

test("card aliases respect endings, holds, competing names and duplicate ownership", () => {
  const a = { ...last, type: "Charge", card: "Sample", status: "Posted", cardEnding: "1234", date: "2026-01-01" };
  const b = { ...a, id: "b", date: "2026-02-01" };
  const c = { ...b, id: "c", date: "2026-03-01" };
  const links = [{ service: "plan", id: a.id, linked: true, row: 2 }];
  const source = { transactions: [a,b,c], links };
  const match = paymentMatcher(source);
  assert.equal(match(c), "plan");
  assert.notEqual(match({ ...c, cardEnding: "5678" }), "plan");
  for (const status of ["Pending authorization", "Temporary hold", "Failed", "Pre-authorization"]) {
    assert.equal(match({ ...a, status }), undefined);
    assert.throws(() => planSubscription({ raw, data: { ...data, transactions: [{ ...a, status }] } }, add, 1, 2));
  }
  links.push({ service: "second", id: b.id, linked: true, row: 3 });
  assert.equal(paymentMatcher(source)(c), undefined);
  links.push({ service: "third", id: b.id, linked: true, row: 4 });
  assert.throws(() => paymentMatcher(source), /Duplicate/);
});
