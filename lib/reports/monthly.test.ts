import { categoryGroups } from "./category-filters";
import assert from "node:assert/strict";
import test from "node:test";
import { transactionFixture } from "../transactions/fixtures";
import { monthlyReportFixture } from "./fixtures";
import { buildMonthlyReport, netCardTotals, summarizeContributions, runningSavings, runningTotals, loadMonthlyReport } from "./monthly";

function copyFixture(): [unknown[][], unknown[][]] {
  return [
    monthlyReportFixture[0].map((row) => [...row]),
    monthlyReportFixture[1].map((row) => [...row]),
  ];
}

test("uses separate gross charges and signed budget allocations", () => {
  const report = buildMonthlyReport(monthlyReportFixture, "2026-11");
  assert(report.status === "ready");
  assert.equal(report.source, "fixture");
  assert.equal(report.grossCardChargesMinor, 20_000);
  assert.equal(report.netBudgetSpendingMinor, 19_500);
  assert.deepEqual(report.grossByCard.map((card) => card.amountMinor), [15_000, 5_000]);
  assert.deepEqual(report.contributions.gross.map((row) => row.amountMinor), [2_500, 2_500, 5_000, 10_000]);
  assert.deepEqual(report.contributions.net.map((row) => row.amountMinor), [2_500, 2_500, -2_000, 5_000, 1_500, 6_000, 4_000]);
  assert.equal(new Set(report.contributions.net.map((row) => row.key)).size, 7);
  assert.equal(report.asOfDate, "2026-11-26");
});

test("ignores padding in report card names, endings, and charge labels", () => {
  const fixture = copyFixture();
  fixture[0][1][2] = " Sample Everyday Card ";
  fixture[0][1][3] = "1122 ";
  fixture[0][5][5] = " Charge ";
  fixture[0][6][2] = "Venmo ";
  fixture[1][2][1] = " Sample Everyday Card ";
  fixture[1][6][1] = "Venmo ";

  const report = buildMonthlyReport(fixture, "2026-11");
  assert.deepEqual(report, buildMonthlyReport(monthlyReportFixture, "2026-11"));
});

test("distinguishes an empty selected period from unsupported workbook columns", () => {
  const report = buildMonthlyReport(monthlyReportFixture, "2026-10");
  assert(report.status === "empty");
  assert.deepEqual(report.availableMonths, ["2026-11"]);
  assert.equal(report.asOfDate, null);
  assert.equal(report.netBudgetSpendingMinor, 0);

  const fixture = copyFixture();
  fixture[1][0][12] = "Different metric";
  assert.throws(() => buildMonthlyReport(fixture, "2026-11"), /report columns/);
});

test("fails on unavailable workbook values instead of treating them as zero", () => {
  const fixture = copyFixture();
  fixture[1][1][12] = "#REF!";
  assert.throws(() => buildMonthlyReport(fixture, "2026-11"), /workbook amount/);

  fixture[1][1][0] = "#N/A";
  assert.throws(() => buildMonthlyReport(fixture, "2026-11"), /workbook date/);
});

test("prefers the latest completed month in the workbook timezone", () => {
  const fixture = copyFixture();
  const october31 = Number(fixture[0].at(-1)?.[0]) - 6;
  fixture[0].push([october31, "", "Sample Everyday Card", 1122, "October sample", "Charge", 10]);

  const beforeMonthBoundary = buildMonthlyReport(fixture, undefined, new Date("2026-12-01T00:15:00Z"));
  assert(beforeMonthBoundary.status === "ready");
  assert.equal(beforeMonthBoundary.month, "2026-10");
  assert.equal(beforeMonthBoundary.asOfDate, "2026-10-31");

  const afterMonthBoundary = buildMonthlyReport(fixture, undefined, new Date("2026-12-01T08:01:00Z"));
  assert(afterMonthBoundary.status === "ready");
  assert.equal(afterMonthBoundary.month, "2026-11");
  assert.equal(afterMonthBoundary.grossCardChargesMinor, 20_000);
});

test("the dashboard opens on the current workbook month even before any transactions arrive", async (t) => {
  const originalSource = process.env.BUDGET_DATA_SOURCE;
  t.after(() => {
    if (originalSource === undefined) delete process.env.BUDGET_DATA_SOURCE;
    else process.env.BUDGET_DATA_SOURCE = originalSource;
  });
  process.env.BUDGET_DATA_SOURCE = "fixture";
  t.mock.timers.enable({ apis: ["Date"], now: new Date("2026-12-01T07:59:00Z") });

  const november = await loadMonthlyReport();
  assert.equal(november.month, "2026-11");
  assert.equal(november.status, "ready");

  t.mock.timers.setTime(Date.parse("2026-12-01T08:00:00Z"));
  const december = await loadMonthlyReport();
  assert.equal(december.month, "2026-12");
  assert.equal(december.status, "empty");
  assert.deepEqual(december.availableMonths, ["2026-11"]);
  assert.deepEqual(await loadMonthlyReport("2026-11"), november);

  process.env.BUDGET_DATA_SOURCE = "";
  const unavailable = await loadMonthlyReport();
  assert.equal(unavailable.month, "2026-12");
  assert.equal(unavailable.status, "unavailable");
});

test("filters signed net contributions by category and combines blank and uncategorized labels", () => {
  const groceries = { key: "1", date: "2026-12-02", label: "Market", category: "Groceries", amountMinor: 1800 };
  const refund = { ...groceries, key: "2", category: " Groceries ", amountMinor: -300 };
  const noCategory = { key: "3", date: "2026-12-04", label: "Shop", amountMinor: 600 };
  const rows = [groceries, refund, noCategory, { ...noCategory, key: "4", category: "Uncategorized", amountMinor: 400 }];
  const filter = (category: string) => summarizeContributions({ net: rows, gross: [] }, [], [category]);
  assert.deepEqual(filter("Groceries").contributions.net, [groceries, refund]);
  assert.equal(filter("Groceries").netBudgetSpendingMinor, 1500);
  assert.equal(filter("Uncategorized").netBudgetSpendingMinor, 1000);
  assert.deepEqual(filter("Dining").contributions.net, []);
});

test("overview intersects multi-select filters across both ledgers and daily totals", () => {
  const report = buildMonthlyReport(monthlyReportFixture, "2026-11");
  assert.equal(report.status, "ready");
  const selected = summarizeContributions(report.contributions,
    ["Sample Everyday Card ending in 1122", "Venmo"], ["Groceries", "Dining", "Uncategorized"]);
  assert.deepEqual(selected.contributions.net.map(row => row.amountMinor), [-2000, 1500, 6000]);
  assert.equal(selected.netBudgetSpendingMinor, 5500);
  assert.deepEqual(netCardTotals(selected.contributions.net).map(({ label, amountMinor }) => [label, amountMinor]), [
    ["Sample Everyday Card ending in 1122", 4000],
    ["Venmo", 1500],
  ]);
  assert.equal(selected.grossCardChargesMinor, 15000);
  assert.deepEqual(selected.grossByCard.map(card => card.amountMinor), [15000]);
  const daily = runningTotals(selected.contributions.net, report.month);
  assert.equal(daily.length, 31);
  assert.equal(daily[17], 7500);
  assert.equal(daily.at(-1), selected.netBudgetSpendingMinor);
  assert.equal(runningTotals(selected.contributions.gross, report.month).at(-1), selected.grossCardChargesMinor);
  assert.deepEqual(summarizeContributions(report.contributions, ["Venmo"], ["Shopping"]).contributions, { net: [], gross: [] });
});

test("report details use a unique verified source without overwriting split categories", () => {
  const [gross, net] = copyFixture();
  const canonical = transactionFixture.map((row) => [...row] as unknown[]);
  const id = "abc123abc123";
  const email = `https://mail.google.com/mail/u/0/#all/${id}`;
  canonical[7][11] = id;
  canonical[7][13] = email;
  gross[0][8] = "Gmail source";
  gross[7][1] = canonical[7][1];
  gross[7][8] = email;
  for (const [index, subcategory] of [[7, "Produce"], [8, "Supplies"]] as const) {
    net[index][7] = subcategory;
    net[index][9] = id;
    net[index][11] = email;
  }

  const report = buildMonthlyReport([gross, net, canonical], "2026-11", undefined, "sheets");
  assert(report.status === "ready");
  const charge = report.contributions.gross.at(-1);
  const split = report.contributions.net.slice(-2);
  assert.ok(charge?.transactionKey);
  assert.equal(charge.timeEt, "15:50:24");
  assert.equal(charge.cardLabel, "Sample Everyday Card ending in 1122");
  assert.equal(charge.status, "Posted");
  assert.equal(charge.type, "Charge");
  assert.ok(split.every((row) => row.cardLabel === charge.cardLabel && row.status === "Posted" && row.type === "Charge"));
  assert.deepEqual(split.map((row) => [row.category, row.subcategory]), [
    ["Groceries", "Produce"], ["Household", "Supplies"],
  ]);
  assert.ok(split.every((row) => row.transactionKey === charge.transactionKey && row.timeEt === charge.timeEt));

  const duplicate = buildMonthlyReport([gross, net, [...canonical, canonical[7]]], "2026-11", undefined, "sheets");
  assert(duplicate.status === "ready");
  assert.equal(duplicate.contributions.gross.at(-1)?.transactionKey, undefined);
  assert.ok(duplicate.contributions.net.slice(-2).every((row) => row.transactionKey === undefined));
});

test("gross auxiliary cells and invalid optional subcategories leave totals available", () => {
  const [gross, net] = copyFixture();
  gross[0][7] = "Status";
  gross[1][7] = "Purchase alert";
  gross[2][7] = "#N/A";
  gross.push(["", "", "", "", "", "", "", "Auxiliary status"]);
  net[1][7] = "#N/A";
  const report = buildMonthlyReport([gross, net], "2026-11");
  assert(report.status === "ready");
  assert.equal(report.grossCardChargesMinor, 20_000);
  assert.equal(report.netBudgetSpendingMinor, 19_500);
  assert.equal(report.contributions.gross[0].status, "Purchase alert");
  assert.equal(report.contributions.gross[1].status, undefined);
});

test("a report row with a conflicting source ID stays in totals without linking to the wrong transaction", () => {
  const [gross, net] = copyFixture();
  net.push([...net[1]]);
  net.at(-1)![2] = "Other merchant";
  const report = buildMonthlyReport([gross, net], "2026-11");
  assert(report.status === "ready");
  assert.equal(report.netBudgetSpendingMinor, 22_000);
  const other = report.contributions.net.find((row) => row.label === "Other merchant");
  assert.ok(other);
  assert.equal(other.transactionKey, undefined);
  assert.equal(other.timeEt, undefined);
});

test("only a full-amount, uniquely linked contribution inherits missing subcategory metadata", () => {
  const [gross, net] = copyFixture();
  net[2][7] = "Explicit";
  const canonical = transactionFixture.map((row) => [...row] as unknown[]);
  canonical[7][9] = "Does not apply to split";
  const report = buildMonthlyReport([gross, net, canonical], "2026-11");
  assert(report.status === "ready");
  const rows = report.contributions.net;
  assert.deepEqual(rows.filter((row) => row.label === "Corner Bookshop").map((row) => row.subcategory), ["Books", "Explicit"]);
  assert.ok(rows.slice(-2).every((row) => row.subcategory === undefined));
});

test("overview keeps child selections scoped across both ledgers and missing months", () => {
  const base = { key: "1", date: "2026-11-04", label: "Market", category: "Home", subcategory: "Supplies", amountMinor: 500 };
  const other = { ...base, key: "2", category: "Office" };
  const refund = { ...base, key: "3", amountMinor: -100 };
  const children = [JSON.stringify(["Home", "Supplies"])];
  const selected = summarizeContributions({ gross: [base, other], net: [base, refund, other] }, [], [], children);
  assert.equal(selected.netBudgetSpendingMinor, 400);
  assert.equal(selected.grossCardChargesMinor, 500);
  assert.equal(runningTotals(selected.contributions.net, "2026-11").at(-1), 400);
  assert.deepEqual(categoryGroups([other], [], children), [
    { category: "Home", children: ["Supplies"] },
    { category: "Office", children: ["Supplies"] },
  ]);
});

test("savings follows dated income and spending without counting transfers or future days", () => {
  const rows = [{ date: "2026-11-01", amountMinor: 1250 }, { date: "2026-11-03", amountMinor: -250 }];
  const posted = ["Paycheck", "Savings transfer", "Bonus"].map(name => ({ day: "2026-11-02", name, amount: 2000 }));
  assert.deepEqual(runningSavings(rows, "2026-11", posted, "2026-11-03"), [0, -1250, 2750, 3000]);
  assert.deepEqual(runningSavings(rows, "2026-11", [], "2026-11-03"), []);
});
