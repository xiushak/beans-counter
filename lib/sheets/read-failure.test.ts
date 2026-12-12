import assert from "node:assert/strict";
import test from "node:test";
import { classifySheetsFailure } from "./read-failure";

test("identifies a disabled Sheets API from either Google error format", async () => {
  const detailed = Response.json({
    error: { details: [{ reason: "SERVICE_DISABLED" }], message: "private upstream details" },
  }, { status: 403 });
  const legacy = Response.json({ error: { errors: [{ reason: "accessNotConfigured" }] } }, { status: 403 });

  assert.equal(await classifySheetsFailure(detailed), "sheets-api-disabled");
  assert.equal(await classifySheetsFailure(legacy), "sheets-api-disabled");
});

test("distinguishes an expired grant, missing permission, and failed read", async () => {
  const insufficient = Response.json({
    error: { details: [{ reason: "ACCESS_TOKEN_SCOPE_INSUFFICIENT" }] },
  }, { status: 403 });
  const limited = Response.json({ error: { errors: [{ reason: "userRateLimitExceeded" }] } }, { status: 403 });

  assert.equal(await classifySheetsFailure(new Response(null, { status: 401 })), "sheets-reconnect");
  assert.equal(await classifySheetsFailure(insufficient), "sheets-reconnect");
  assert.equal(await classifySheetsFailure(new Response("not JSON", { status: 403 })), "workbook-access");
  assert.equal(await classifySheetsFailure(new Response(null, { status: 404 })), "workbook-access");
  assert.equal(await classifySheetsFailure(new Response(null, { status: 400 })), "workbook-data");
  assert.equal(await classifySheetsFailure(limited), "upstream");
  assert.equal(await classifySheetsFailure(new Response(null, { status: 503 })), "upstream");
});
