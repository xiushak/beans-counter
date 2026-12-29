import assert from "node:assert/strict";
import test from "node:test";
import { REIMBURSEMENT_HEADERS } from "../planning/data";
import { CANONICAL_HEADER, editMarkerHeader, MONTH_REGISTRY_RANGE, parseTransactions, recordIdHeader, TRANSACTION_HEADER } from "../transactions/data";
import { reimbursementBalancesRange, reimbursementTabDefinition } from "../transactions/reimbursement-data";
import { bulkSnapshots } from "./bulk-snapshot";

const access = { actor: "sample", token: "sample", id: "sample" };
const rows = ["0123456789ab", "1123456789ab"].map((id, i) => [
  46021, "", "Sample", "1111", "Test store", "Charge", 12, "Posted", "Books", "", "old", id,
  "https://docs.google.com/spreadsheets/d/sample/edit#gid=100&range=B" + (6 + i),
  "https://mail.google.com/mail/u/0/#all/" + id, "", "Private memo",
]);
const ledger = parseTransactions([TRANSACTION_HEADER, ...rows]);

test("tag snapshots batch the selected rows and exclude stale records and unrelated memo data", async t => {
  const old = process.env.BUDGET_RECORD_ID_COLUMN;
  process.env.BUDGET_RECORD_ID_COLUMN = "AB";
  t.after(() => {
    if (old === undefined) delete process.env.BUDGET_RECORD_ID_COLUMN;
    else process.env.BUDGET_RECORD_ID_COLUMN = old;
  });
  const ids = rows.map(() => crypto.randomUUID());
  const mock = t.mock.method(globalThis, "fetch", async (url: URL) => {
    const ranges = url.searchParams.getAll("ranges");
    if (ranges[0] === MONTH_REGISTRY_RANGE) {
      return Response.json({ valueRanges: [{ values: [["Transaction tabs", "Sheet ID"], ["2026-12", 100]] }] });
    }
    const valueRanges = rows.flatMap((row, i) => {
      const canonical = [...row.slice(0, 8), row[13], "", "Books", "", i ? "changed" : "old", "Private memo"];
      return [CANONICAL_HEADER, canonical, [recordIdHeader], [ids[i]], [editMarkerHeader]].map(fields => ({ values: [fields] }));
    });
    assert.equal(ranges.length, valueRanges.length);
    return Response.json({ valueRanges });
  });
  const result = await bulkSnapshots(access, [], "tags", ledger, ledger);
  assert.equal(mock.mock.callCount(), 2);
  assert.equal(result.length, 1);
  assert.equal(result[0].editor?.recordId, ids[0]);
  assert.ok(!JSON.stringify(result).includes("Private memo"));
});

test("full reimbursement previews exclude manually tracked charges and require an initialized tracker", async t => {
  const tab = { title: reimbursementTabDefinition.title, sheetId: 12, gridProperties: { rowCount: 5001, columnCount: 4 } };
  t.mock.method(globalThis, "fetch", async (url: URL) => {
    const values = url.searchParams.get("ranges") === reimbursementBalancesRange
      ? [REIMBURSEMENT_HEADERS] : [reimbursementTabDefinition.headers, [rows[0][11], 400, 0, crypto.randomUUID()]];
    return Response.json({ valueRanges: [{ values }] });
  });
  assert.deepEqual(await bulkSnapshots(access, [], "reimbursement", ledger, ledger), []);
  const result = await bulkSnapshots(access, [tab], "reimbursement", ledger, ledger);
  assert.equal(result.length, 1);
  assert.equal(result[0].reimbursement?.transactionId, rows[1][11]);
});
