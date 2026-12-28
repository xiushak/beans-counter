import assert from "node:assert/strict";
import test from "node:test";
import { ACTIVITY_HEADERS } from "../planning/cash-flow";
import { buildMonthlyReport } from "../reports/monthly";
import { venmoHeaders } from "../review/venmo";
import { checkingDebits, checkingNetRows } from "./checking";
import { receiptChoices } from "./reimbursement-credits";
import { GROSS_REPORT_HEADER, NET_REPORT_HEADER } from "./report-identity";
import { memoIndex } from "./memos";
import { parseWorkbookEdit } from "../workbook/schema";

const day = 46000;
const rent = [day, "Rent", -1250, "Posted", "Confirmation WFexample-0 | bank"];
const rows = [ACTIVITY_HEADERS, rent, rent, [day, "Water", -40, "Posted"],
  [day, "Chase card payment", -250, "Posted"], [day, "Venmo transfer", -15, "Posted"],
  [day, "Account transfer", -300, "Posted"], [day, "Gas", -12, "Planned"], [day, "Bill", -5, "Canceled"]];

test("checking expenses feed transaction details and net spending once without changing gross", () => {
  const debits = checkingDebits(rows);
  assert.deepEqual(debits.map(row => row.summary.amountMinor), [125000, 4000]);
  const report = buildMonthlyReport([[GROSS_REPORT_HEADER], [NET_REPORT_HEADER, ...checkingNetRows(rows)]], "2025-12");
  if (report.status !== "ready") assert.fail();
  assert.equal(report.grossCardChargesMinor, 0);
  assert.equal(report.netBudgetSpendingMinor, 129000);
  assert.equal(report.contributions.net[0].transactionKey, debits[0].summary.key);
});

test("app memos require unique identities and bounded text", () => {
  const [row] = checkingDebits(rows);
  const id = row.cells[11];
  assert.equal(memoIndex([row, row]).get(String(id)), null);
  const parse = (memo: string) => parseWorkbookEdit({ type: "transaction.memo.set",
    requestId: "01234567-89ab-4cde-8abc-0123456789ab", payload: { id, key: row.summary.key, expected: "", memo, revision: "" } });
  assert.ok(parse("December rent"));
  assert.equal(parse("a".repeat(1001)), null);
});

test("receipt search excludes cash-outs, paychecks, duplicate Venmo IDs and existing links", () => {
  const receipt = [day, "Received", "Example", 12, "Cafe", "", "", "", "Review", "", "", "",
    "1234567890123456789", "https://mail.google.com/mail/u/0/#all/1234567890123456"];
  const bank = [...rows, [day, "Paycheck", 1000, "Posted"], [day, "Venmo transfer", 12, "Posted"],
    [day, "Zelle from Example", 15, "Posted", "Confirmation example | verified"], [day, "Deposit", 12, "Planned"]];
  const choices = (...items: unknown[][]) => receiptChoices(bank, [venmoHeaders, ...items], "2025-12-12");
  assert.deepEqual(choices(receipt).map(row => row.amountMinor), [-1500, -1200]);
  assert.equal(choices(receipt, receipt).length, 1);
  assert.equal(choices([...receipt.slice(0, 8), "Reimbursement", "linked", ...receipt.slice(10)]).length, 1);
});

test("memo planning rechecks the bank event and saves literal user text without touching the bank row", async t => {
  const { planMemo } = await import("./memos");
  const [row] = checkingDebits(rows);
  const access = { id: "fixture", token: "fixture" };
  const edit = {
    type: "transaction.memo.set" as const, requestId: "01234567-89ab-4cde-8abc-0123456789ab",
    payload: { id: String(row.cells[11]), key: row.summary.key, expected: "", memo: "=example", revision: "" },
  };
  t.mock.method(globalThis, "fetch", async () => Response.json({ valueRanges: [{ values: rows }] }));
  const plan = await planMemo(access, [], edit);
  assert.equal(plan.requests.length, 3);
  assert.match(JSON.stringify(plan.requests[2]), /"stringValue":"=example"/);
  await assert.rejects(planMemo(access, [], { ...edit, payload: { ...edit.payload, expected: "stale" } }), /changed/);
});

test("card autopays and savings contributions stay out of spending", () => {
  const names = ["Chase Sapphire Autopay", "Chase Freedom Autopay", "Brokerage contribution", "Electric autopay"];
  const activity = names.map(name => [day, name, -10, "Posted"]);
  assert.deepEqual(checkingDebits([ACTIVITY_HEADERS, ...activity]).map(row => row.summary.merchant), ["Electric autopay"]);
});

test("Venmo cash-out and generic checking deposits cannot be claimed alongside the original receipt", () => {
  const receipt = [day,"Received","Example",12,"Cafe","","","","Review","","","","1234567890123456789",
    "https://mail.google.com/mail/u/0/#all/1234567890123456"];
  const bank = [rows[0], ...["VENMO*CASHOUT","Deposit","Venmo reimbursement"].map((name,i) =>
    [day,name,12,"Posted","Confirmation x"+i+" | bank"])];
  const choices = receiptChoices(bank,[venmoHeaders,receipt],"2025-12-12");
  assert.deepEqual(choices.map(row=>row.card),["Venmo"]);
});

test("bank references that conflict or reuse Venmo evidence cannot create a second receipt", () => {
  const email = "https://mail.google.com/mail/u/0/#all/1234567890123456";
  const receipt = [day,"Received","Example",12,"Cafe","","","","Review","","","","1234567890123456789",email];
  const bank = [rows[0],
    [day,"Reimbursement",12,"Posted","Confirmation abc | " + email],
    [day,"Reimbursement",12,"Posted","Confirmation 1234567890123456789 | bank"],
    [day,"Zelle from Example",12,"Posted","Confirmation clash | bank"],
    [day,"Zelle from Example",14,"Posted","Confirmation clash | bank"]];
  assert.deepEqual(receiptChoices(bank,[venmoHeaders,receipt],"2025-12-12").map(r => r.card),["Venmo"]);
});
