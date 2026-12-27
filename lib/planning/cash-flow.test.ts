import assert from "node:assert/strict";
import test from "node:test";
import { ACTIVITY_HEADERS, buildCashFlow, historicalCashFlow, FORECAST_HEADERS, shiftDay } from "./cash-flow";
import { readReimbursements, REIMBURSEMENT_HEADERS, SCHEDULE_HEADERS, SPLIT_HEADERS } from "./data";

const today = "2027-01-02";
const d = Date.parse(today) / 86_400_000 + 25_569;
function forecast(activity: unknown[][], bills: unknown[][], daily: unknown[][] = [], opening: unknown = 100, asOf: unknown = d - 1) {
  return buildCashFlow([
    [["Opening balance", "", "", "Balance as of"], ["", opening, "", "", asOf], [], FORECAST_HEADERS, ...daily],
    [ACTIVITY_HEADERS, ...activity], [SCHEDULE_HEADERS, ...bills],
  ], today);
}

test("replaces a variable paycheck and posted bill once, including the workbook daily totals", () => {
  const rows = [[d, "Payroll", 1150, "Posted"], [d, "Rent", -500, "Posted"]];
  const bills = [["Paycheck", "Money in", 1200, "Every 2 weeks", d + 1, "Checking", "", true],
    ["Rent", "Money out", 500, "Monthly", d, "Checking", "", true]];
  const flow = forecast(rows, bills, [[d, 0, 500], [d + 1, 1200, 0]]);
  assert.equal(flow.series.length, 30);
  assert.equal(flow.series[0].balance, 75000);
  assert.equal(flow.payday, shiftDay(today, 15));
  assert.equal(flow.incoming, 355000);
  assert.equal(flow.outgoing, 50000);
  assert.equal(flow.series.at(-1)?.balance, 315000);
  assert.equal(forecast(rows, bills, [], 750, d).series[0].balance, 75000);
});

test("a held reimbursement offsets its charge independently of a single bank transfer", () => {
  const received = readReimbursements([[REIMBURSEMENT_HEADERS,
    ["linked", d, "Dinner", 80, 35, 35, 0, 45, 45, "Settled"]], [SPLIT_HEADERS]]);
  assert.equal(received.charges[0].net, 4500);
  assert.equal(forecast([], []).incoming, 0);
  const transfer = [d, "Venmo transfer", 35, "Posted", "Confirmation WFsample-0 | bank"];
  const flow = forecast([transfer, transfer, [d, "Card payment", -25, "Posted"],
    [d, "Account transfer", -10, "Posted"]], []);
  assert.equal(flow.events.length, 3);
  assert.equal(flow.incoming, 3500);
  assert.equal(flow.outgoing, 3500);
  assert.equal(flow.series[0].balance, 10000);
  assert.equal(forecast([[d, "Reimbursement", 35, "Posted"]], []).events[0].name, "Reimbursement");
});

test("available pending is an estimate, displaced by posting and never stacked with scheduled pay", () => {
  const early = [d, "Paycheck", 550, "Planned", "Available pending | Confirmation WFsample-0 | bank"];
  const bills = [["Salary", "Money in", 500, "Once", d + 2, "Checking", "", true]];
  const daily = [[d, 550, 0], [d + 2, 500, 0]];
  for (const activity of [[early], [early, [d, "Paycheck", 550, "Posted"]]]) {
    const flow = forecast(activity, bills, daily);
    assert.equal(flow.incoming, 55000);
    assert.equal(flow.series.at(-1)?.balance, 65000);
  }
});

test("bounds plans to this month and shows the distinct pre-payday low", () => {
  const flow = forecast([[d + 1, "Power", -80, "Planned"], [d + 29, "Rent", -200, "Planned"],
    [d + 30, "Outside", 300, "Planned"], [d, "Gone", 50, "Canceled"]], [
    ["Payroll", "Money in", 100, "Once", d + 4, "Checking", "", true],
    ["Music", "Money out", 20, "Monthly", d, "Card", "", true],
    ["Skipped", "Money in", 25, "Weekly", d, "Checking", "", false],
  ]);
  assert.deepEqual(flow.beforePay, { day: "2027-01-03", balance: 2000 });
  assert.deepEqual(flow.low, { day: "2027-01-31", balance: -8000 });
  assert.equal(flow.events.length, 3);
});

test("missing, stale, future, ambiguous and conflicting data do not produce a false low", () => {
  assert.equal(forecast([], [], [], 0).opening, 0);
  assert.equal(forecast([], [], [], 0).low, null);
  assert.equal(forecast([[d + 1, "Income", 1, "Planned"]], [], [], 0).low?.balance, 0);
  assert.equal(forecast([], [], [], "").low, null);
  for (const asOf of ["", d - 2, d + 1]) assert.equal(forecast([], [], [], 10, asOf).low, null);
  assert.equal(forecast([[d, "Deposit", 50, "Posted"]], []).needsReview, true);
  assert.equal(forecast([], [], [[d, 100, 0]]).low, null);
  assert.equal(forecast([[d, "Rent", -90, "Posted"], [d, "Rent", -90, "Planned"],
    [d + 1, "Rent", -100, "Planned"]], []).low, null);
});

test("empty baseline row still allows upcoming plans without inventing a balance", () => {
  const flow = buildCashFlow([
    [["Opening balance", "", "", "Balance as of"], [], ["60-day forecast"], FORECAST_HEADERS],
    [ACTIVITY_HEADERS, [d - 10, "Deposit", 12, "Posted"], [d + 4, "Utilities", -45, "Planned"]],
    [SCHEDULE_HEADERS, ["Card subscription", "Money out", 20, "Monthly", d, "Card", "", true]],
  ], today);
  assert.equal(flow.opening, null);
  assert.equal(flow.asOf, null);
  assert.equal(flow.low, null);
  assert.equal(flow.outgoing, 4500);
  assert.equal(flow.needsReview, false);
});

test("month end includes earlier postings once and excludes next month from estimates", () => {
  const last = "2028-02-29";
  const serial = Date.parse(last) / 86400000 + 25569;
  const flow = buildCashFlow([
    [["Opening balance", "", "", "Balance as of"], ["", 500, "", "", serial], [], FORECAST_HEADERS],
    [ACTIVITY_HEADERS, [serial - 28, "Paycheck", 300, "Posted"], [serial - 29, "Old", -500, "Posted"],
      [serial, "Water", -20, "Posted"], [serial, "Gas", -15, "Planned"], [serial + 1, "Rent", -400, "Planned"]],
    [SCHEDULE_HEADERS],
  ], last);
  assert.equal(flow.end, last);
  assert.equal(flow.actual.incoming, 30000);
  assert.equal(flow.actual.outgoing, 2000);
  assert.equal(flow.outgoing, 3500);
  assert.deepEqual(flow.series, [{ day: last, balance: 48500 }]);
});

test("past months show only posted checking activity through month-end", () => {
  const leap = Date.parse("2024-02-29") / 86_400_000 + 25_569;
  const rows = [ACTIVITY_HEADERS, [leap - 29, "Prior", 33, "Posted"],
    [leap - 28, "Payroll", 400, "Posted"], [leap, "Rent", -110, "Posted"],
    [leap, "Planned", -55, "Planned"], [leap + 1, "Next", 80, "Posted"]];
  const flow = historicalCashFlow(rows, "2024-02", today);
  assert.equal(flow.through, "2024-02-29");
  assert.equal(flow.forecast, null);
  assert.equal(flow.actual.incoming, 40000);
  assert.equal(flow.actual.outgoing, 11000);
  assert.equal(historicalCashFlow(rows, "2026-12", today).actual.events.length, 0);
});

test("December shows January payday without crediting either unposted deposit", () => {
  const serial = Date.parse("2026-12-25") / 86400000 + 25569;
  const run = (rows: unknown[][]) => buildCashFlow([
    [["Opening balance", "", "", "Balance as of"], ["", 500, "", "", serial], [], FORECAST_HEADERS],
    [ACTIVITY_HEADERS, ...rows],
    [SCHEDULE_HEADERS, ["Paycheck Deposit", "Money in", 900, "Every 2 weeks", serial, "Checking", "", true]],
  ], "2026-12-26");
  const result = run([]);
  assert.equal(result.payday, "2027-01-08");
  assert.equal(result.paycheck?.amount, 90000);
  assert.equal(result.beforePay, null);
  assert.equal(result.incoming, 0);
  assert.equal(result.unmatchedIncome.length, 1);
  const matched = run([[serial - 1, "Payroll", 890, "Posted"]]);
  assert.equal(matched.unmatchedIncome.length, 0);
  assert.equal(matched.incoming, 89000);
});

test("rolls a recorded closing balance across months and starts projections at the calculated balance", () => {
  const pay = [d - 5, "Payroll", 800, "Posted", "Confirmation abc123 | bank"];
  const result = forecast([[d, "Rent", -300, "Posted"], [d - 10, "Old", 90, "Posted"],
    pay, pay, [d, "Bonus", 25, "Planned", "Available pending | bank"],
    [d + 1, "Power", -50, "Planned"]], [], [], 0, d - 10);
  assert.equal(result.calculated, 50000);
  assert.deepEqual(result.ledger.map(row => row.balance), [80000, 50000]);
  assert.equal(result.actual.incoming, 0);
  assert.equal(result.series[0].balance, 52500);
  assert.equal(result.series[1].balance, 47500);
  assert.equal(forecast([pay], [], [], 0, d).calculated, 0);
  assert.equal(forecast([pay], [], [], "", d).calculated, null);
  assert.equal(forecast([pay], [], [], 100, d + 1).calculated, null);
});
