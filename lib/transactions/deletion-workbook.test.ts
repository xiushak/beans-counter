import assert from "node:assert/strict";
import { test, type TestContext } from "node:test";
import { REPORT_RANGES } from "../reports/monthly";
import { WorkbookWriteError } from "../workbook/sheets";
import { TRANSACTION_HEADER, TRANSACTION_RANGE } from "./data";
import { getTransactionDeletion, planTransactionDeletion, readDeletionAwareReportRanges, readTransactionDeletions } from "./deletion-workbook";
import { grossReportWithEmailRange, netTransactionReportRange, transactionDeletionTabDefinition } from "./deletion";
import { GROSS_REPORT_HEADER, NET_REPORT_HEADER } from "./report-identity";

const transactionId = "12abcdef12345678";
const revision = "0683d54e-3097-42e4-a8c2-9886d28fa323";
const requestId = "12df6b7d-6bb1-4f8e-a9f8-2b7a8325ff81";
const access = { id: "test-workbook", token: "test-token", actor: "owner" };
const tab = { title: transactionDeletionTabDefinition.title, sheetId: 42, gridProperties: { rowCount: 5001, columnCount: 3 } };
const deletionRange = `'${tab.title}'!A1:C5001`;
const gmail = `https://mail.google.com/mail/u/0/#all/${transactionId}`;
const day = 46352;
const canonical = [TRANSACTION_HEADER, [day, "", "Card", "", "Shop", "Charge", 24, "", "", "", "", transactionId, "", gmail]];
const gross = [[...GROSS_REPORT_HEADER, "Status", "Gmail source"], [...canonical[1].slice(0, 8), gmail]];
const net = [NET_REPORT_HEADER, [day, "Card", "Shop", "Charge", 24, "", "", "", "", transactionId, "", gmail, 24]];
const identityRanges = [grossReportWithEmailRange, netTransactionReportRange];

function mockSheets(t: TestContext, handler: (query: URLSearchParams) => Response) {
  const oldId = process.env.GOOGLE_SHEETS_SPREADSHEET_ID;
  const oldEnvironment = process.env.VERCEL_ENV;
  process.env.GOOGLE_SHEETS_SPREADSHEET_ID = access.id;
  delete process.env.VERCEL_ENV;
  t.after(() => {
    if (oldId === undefined) delete process.env.GOOGLE_SHEETS_SPREADSHEET_ID;
    else process.env.GOOGLE_SHEETS_SPREADSHEET_ID = oldId;
    if (oldEnvironment !== undefined) process.env.VERCEL_ENV = oldEnvironment;
  });
  const calls: string[][] = [];
  t.mock.method(globalThis, "fetch", async (input: URL) => {
    const query = input.searchParams;
    calls.push(query.getAll("ranges"));
    return handler(query);
  });
  return calls;
}

function values(...ranges: (readonly (readonly unknown[])[])[]) {
  return Response.json({ valueRanges: ranges.map((rows) => ({ values: rows })) });
}

test("deletion readiness reuses the provided tabs and canonical transaction snapshot", async (t) => {
  const requests = mockSheets(t, (query) => query.get("valueRenderOption") === "FORMULA"
    ? values([transactionDeletionTabDefinition.headers]) : values(gross, net));
  const deletions = await readTransactionDeletions(access.token, [tab]);
  const detail = await getTransactionDeletion(access, transactionId, deletions, canonical);
  assert.equal(detail?.canEdit, true);
  assert.deepEqual(requests, [[deletionRange], identityRanges]);
});

test("deletion planning rejects a stale displayed amount and restore needs only the tombstone", async (t) => {
  let deleted = false;
  const requests = mockSheets(t, (query) => query.get("valueRenderOption") === "FORMULA"
    ? values([transactionDeletionTabDefinition.headers, [transactionId, deleted, revision]]) : values(gross, net, canonical));
  await assert.rejects(planTransactionDeletion(access, [tab], {
    type: "transaction.deletion.set", requestId, payload: {
      transactionId, deleted: true, expectedRevision: revision,
      expected: { date: "2026-11-26", merchant: "Shop", amountMinor: 2500 },
    },
  }), (error) => error instanceof WorkbookWriteError && error.status === 409);
  assert.deepEqual(requests, [[deletionRange], [...identityRanges, TRANSACTION_RANGE]]);

  requests.length = 0;
  deleted = true;
  const restore = await planTransactionDeletion(access, [tab], {
    type: "transaction.deletion.set", requestId, payload: { transactionId, expectedRevision: revision, deleted: false },
  });
  assert.deepEqual(restore.audit, [transactionId, "true", "false"]);
  assert.equal(restore.requests.length, 1);
  assert.deepEqual(requests, [[deletionRange]]);
});

test("a metadata failure preserves classified report errors", async (t) => {
  mockSheets(t, (query) => query.has("ranges") ? new Response(null, { status: 401 }) : new Response(null, { status: 500 }));
  const result = await readDeletionAwareReportRanges(access.token, REPORT_RANGES);
  assert.deepEqual(result, { ok: false, reason: "sheets-reconnect" });
});

test("a classified metadata failure is surfaced when the report read succeeds", async (t) => {
  mockSheets(t, (query) => query.has("ranges") ? values(gross, net, canonical, []) : Response.json({
    error: { details: [{ reason: "SERVICE_DISABLED" }] },
  }, { status: 403 }));
  const result = await readDeletionAwareReportRanges(access.token, REPORT_RANGES);
  assert.deepEqual(result, { ok: false, reason: "sheets-api-disabled" });
});
