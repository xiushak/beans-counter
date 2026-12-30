import assert from "node:assert/strict";
import test from "node:test";
import { ACTIVITY_HEADERS } from "../planning/cash-flow";
import { canStartSubscription } from "../planning/eligibility";
import { venmoHeaders } from "../review/venmo";
import { parseWorkbookEdit } from "../workbook/schema";
import { updateRow } from "../workbook/sheets";
import { checkingNetRows, checkingTransactions, eventId } from "./checking";
import { expenseIndex, indexTransactionsById } from "./data";
import { filterDeletedTransactions, parseTransactionDeletions, transactionDeletionTabDefinition } from "./deletion";
import { applyDetails, expenseRows, parseDetails, planExpenseDetails } from "./expense-edits";
import { manualHeaders, manualNetRows, manualTransaction, manualValues, parseManualRows } from "./manual-ledger";
import { refundEditor, refundMutation } from "./refund-edit";
import { indexRefundLinks, refundHeaders } from "./refund-links";
import { readReimbursementOverrides, reimbursementTabDefinition } from "./reimbursement-data";
import { detachVenmo, verifiedReimbursementCharges } from "./reimbursements";
import { parseTransactionFilters } from "./data";

const requestId = "bd000010-6001-4cf0-8b08-50719f3071f1";
const entry = { id: "bd000011-6001-4cf0-8b08-50719f3071f1", date: "2024-01-10", merchant: "Shop",
  cents: 2000, account: "Cash", category: "Shopping", subcategory: "", memo: "", tags: "", revision: requestId, deleted: false };
const manual = manualTransaction(entry);
const bank = [ACTIVITY_HEADERS, [45000, "Shop", -20, "Posted", "Confirmation Shop1 | sample"],
  [45001, "Shop refund", 12, "Posted", "Confirmation Shop2 | sample"],
  [45001, "Tax refund", 99, "Posted", "Confirmation Shop3 | sample"],
  [45001, "Deposit", 99, "Posted", "Confirmation Shop4 | sample"]];
const [debit, credit] = checkingTransactions(bank);
const id = String(debit.cells[11]);
const visible = { rows: new Map(), prepared: true };
const headers = ["Expense ID", "Category", "Subcategory", "Split JSON", "Revision"];
const parts = [500,1500].map(cents => ({ category: "Shopping", subcategory: "", tag: "", cents }));

test("only verified active extra expenses can be tracked and subscribed", () => {
  assert.equal(checkingTransactions(bank).length, 2);
  const transactions = [manual, debit, credit];
  assert.equal(verifiedReimbursementCharges(transactions).size, 2);
  for (const tx of [manual, debit]) {
    const key = String(tx.cells[11]);
    assert.ok(canStartSubscription(tx.summary));
    assert.ok(!indexTransactionsById([tx]).get(key));
    assert.equal(expenseIndex([tx, tx]).get(key), null);
    assert.ok(readReimbursementOverrides([reimbursementTabDefinition.headers, [key, 1000, 0, requestId]]).has(key));
    assert.ok(parseWorkbookEdit({ type: "transaction.reimbursement.set", requestId, payload: {
      transactionId: key, expectedMinor: 1000, receivedMinor: 0, expectedRevision: "", expectedLinkedBalance: null,
      expectedBalance: { originalMinor: 2000, expectedMinor: null, receivedMinor: null },
    } }));
  }
  assert.equal(verifiedReimbursementCharges([manualTransaction({ ...entry, deleted: true })]).size, 0);
  assert.equal(canStartSubscription(credit.summary), false);
});

test("checking edits preserve signed totals, hide and restore without losing the source", () => {
  const details = parseDetails([headers, [id, "Shopping", "", JSON.stringify(parts), requestId]]);
  const rows = checkingNetRows(bank);
  assert.deepEqual(expenseRows(rows, details, visible).map(r => r[12]), [5, 15, -12]);
  assert.deepEqual(expenseRows([[...rows[0].slice(0,4), 21, ...rows[0].slice(5)]], details, visible).map(r => r[6]), ["Shopping"]);
  const removed = parseTransactionDeletions([transactionDeletionTabDefinition.headers, [id, true, requestId]])!;
  assert.deepEqual(expenseRows(rows, details, removed).map(r => r[12]), [-12]);
  const deleted = filterDeletedTransactions(removed, [debit], parseTransactionFilters(new URLSearchParams())!, true);
  assert.equal(deleted.deletedItems[0].summary?.key, debit.summary.key);
  const restored = parseTransactionDeletions([transactionDeletionTabDefinition.headers, [id, false, requestId]])!;
  assert.equal(expenseRows(rows, details, restored).length, 3);
  assert.equal(bank[1][2], -20);
});

test("checking category and split writes verify current sources and never write the bank tab", async t => {
  const settings = [["Spending Category", "", "", "", "Shopping subcategory", "", "", "Spending Category", "Subcategory"], ["Shopping"]];
  t.mock.method(globalThis, "fetch", async (url: URL) => Response.json({
    valueRanges: url.searchParams.getAll("ranges").map(range => ({ values: range === "settings" ? settings : bank })),
  }));
  const access = { id: "fixture", token: "fixture" };
  const payload = { transactionId: id, category: "Shopping", subcategory: "", expectedRevision: "" };
  const edit = { type: "transaction.category.set" as const, requestId, payload };
  assert.ok(parseWorkbookEdit(edit));
  const plan = await planExpenseDetails(access, [], edit, ["settings"], visible);
  assert.deepEqual(plan.requests[2], updateRow(1, 2, 1, [id,"Shopping","","[]",requestId]));
  const revision = applyDetails(debit, new Map()).split.revision;
  const split = (amount: number, version = revision) => planExpenseDetails(access, [], {
    type: "transaction.split.set", requestId, payload: { id, revision: version, parts: [parts[0], { ...parts[1], cents: amount }] },
  }, ["settings"], visible);
  assert.equal((await split(1500)).requests.length, 3);
  await assert.rejects(split(1501), /total/);
  await assert.rejects(split(1500, "a".repeat(64)), /changed/);
});

test("manual refunds round trip as signed net entries and can match like checking credits", () => {
  const refund = { ...entry, id: requestId, refund: true as const, cents: 1200 };
  const entries = parseManualRows([manualHeaders, manualValues(entry), manualValues(refund)]);
  const details = parseDetails([headers, [manual.cells[11], "", "", JSON.stringify(parts), requestId]]);
  assert.deepEqual(expenseRows(manualNetRows(entries), details, visible).map(r => r[12]), [5,15,-12]);
  const rows = [[...refundHeaders, "Evidence / notes", "Refund source", "Purchase source"]];
  for (const [tx, payment] of [[manual,manualTransaction(refund)], [debit,credit]]) {
    const index = expenseIndex([tx, payment]);
    const purchase = String(tx.cells[11]), refund = String(payment.cells[11]);
    const editor = refundEditor(purchase, rows, index, visible)!;
    assert.equal(editor.refunds.length, 1);
    assert.equal(refundEditor(purchase, rows, index, visible, new Set([refund]))?.refunds.length, 0);
    const edit = { purchase, refund, id: purchase, revision: editor.revision };
    assert.ok(parseWorkbookEdit({ type: "transaction.refund.set", requestId, payload: edit }));
    const result = refundMutation(1, rows, index, visible, edit);
    assert.equal(indexRefundLinks([...rows, JSON.parse(result.audit[2])], index, visible).size, 2);
  }
});

test("deleting a reimbursement detaches only verified native Venmo receipts", () => {
  const ref = "123456789012345";
  const row = [45000, "Received", "Sample", 12, "", "", "", "", "Reimbursement", "original", "", "", ref,
    "https://mail.google.com/mail/u/0/#all/123456789abc"];
  const rows = [venmoHeaders, row, [...row.slice(0,9), "other"]];
  assert.deepEqual(detachVenmo(rows, 8, "original", new Set(), 1200), [updateRow(8, 7, 9, ["Other receipt",""])]);
  assert.throws(() => detachVenmo(rows, 8, "original", new Set([eventId("venmo", ref)]), 1200));
  assert.throws(() => detachVenmo([...rows, row], 8, "original", new Set(), 2400));
  assert.throws(() => detachVenmo(rows, 8, "original", new Set(), 1100));
});

test("one workbook snapshot supports separate subscription links, reimbursement targets and reversible checking deletion", async t => {
  const { planReimbursementEdit } = await import("./reimbursements");
  const { planTransactionDeletion } = await import("./deletion-workbook");
  const { subscriptionState, planSubscription } = await import("../planning/subscriptions");
  const { linkedTransactions } = await import("../planning/matching");
  const { TRANSACTION_HEADER } = await import("./data");
  const { REIMBURSEMENT_HEADERS, RECURRING_HEADERS, SCHEDULE_HEADERS } = await import("../planning/data");
  const access = { id: "fixture", token: "fixture", actor: "fixture" };
  const old = process.env.GOOGLE_SHEETS_SPREADSHEET_ID;
  const env = process.env.VERCEL_ENV;
  process.env.GOOGLE_SHEETS_SPREADSHEET_ID = access.id;
  delete process.env.VERCEL_ENV;
  t.after(() => {
    if (old === undefined) delete process.env.GOOGLE_SHEETS_SPREADSHEET_ID;
    else process.env.GOOGLE_SHEETS_SPREADSHEET_ID = old;
    if (env !== undefined) process.env.VERCEL_ENV = env;
  });
  const tabs = ["Subscription Links", "Expense Subscription Links", "Manual Transactions",
    "Transaction Reimbursements", "Transaction Deletions"].map((title,i) => ({
      title, sheetId: i + 1, gridProperties: { rowCount: 5001, columnCount: i === 2 ? 11 : i === 3 ? 4 : 3 },
    }));
  let hidden = false;
  const linkHeaders = ["Service", "Transaction ID", "Linked"];
  t.mock.method(globalThis, "fetch", async (url: URL) => Response.json({
    valueRanges: url.searchParams.getAll("ranges").map(range => {
      if (range.includes("Checking Cash Flow")) return { values: bank };
      if (range.includes("Manual Transactions")) return { values: [manualHeaders, manualValues(entry)] };
      if (range.includes("Transaction Deletions")) return { values: [transactionDeletionTabDefinition.headers,
        ...(hidden ? [[id, true, requestId]] : [])] };
      if (range.includes("Transaction Reimbursements")) return { values: [reimbursementTabDefinition.headers] };
      if (range.includes("Reimbursements")) return { values: [REIMBURSEMENT_HEADERS] };
      if (range.includes("Expense Subscription Links")) return { values: [linkHeaders, ["Home",id,true]] };
      if (range.includes("Subscription Links")) return { values: [linkHeaders] };
      if (range.includes("Budget Data")) return { values: [TRANSACTION_HEADER] };
      if (range.includes("Category Settings")) return { values: [] };
      return { values: range.includes("L6:") ? [RECURRING_HEADERS] : [SCHEDULE_HEADERS, ["Home","Money out",20]] };
    }),
  }));
  const state = await subscriptionState(access, tabs);
  assert.deepEqual(linkedTransactions(state.data, "Home").map(tx => tx.id), [id]);
  const manualId = String(manual.cells[11]);
  const link = planSubscription(state, { action: "link", transactionId: manualId, name: "Home",
    expectedRevision: state.data.revision }, 6, 1);
  assert.deepEqual(link.requests, [updateRow(2, 3, 1, ["Home",manualId,true])]);
  const track = (transactionId: string) => planReimbursementEdit(access, tabs, { requestId, payload: {
    transactionId, expectedMinor: 1000, receivedMinor: 0, expectedRevision: "", expectedLinkedBalance: null,
    expectedBalance: { originalMinor: 2000, expectedMinor: null, receivedMinor: null },
  } });
  for (const target of [id, manualId]) {
    assert.deepEqual((await track(target)).requests, [updateRow(4, 2, 1, [target,1000,0,requestId])]);
  }
  const remove = (amountMinor: number) => planTransactionDeletion(access, tabs, {
    requestId, type: "transaction.deletion.set", payload: { transactionId: id, deleted: true,
      expectedRevision: "", expected: { merchant: "Shop", date: debit.summary.date, amountMinor } },
  });
  await assert.rejects(remove(2001), /changed/);
  assert.deepEqual((await remove(2000)).requests, [updateRow(5, 2, 1, [id,true,requestId])]);
  hidden = true;
  await assert.rejects(track(id), /Restore/);
  assert.equal(linkedTransactions((await subscriptionState(access, tabs)).data, "Home").length, 0);
  const restore = await planTransactionDeletion(access, tabs, { type: "transaction.deletion.set",
    requestId: entry.id, payload: { transactionId: id, deleted: false, expectedRevision: requestId } });
  assert.deepEqual(restore.requests, [updateRow(5, 2, 1, [id,false,entry.id])]);
});
