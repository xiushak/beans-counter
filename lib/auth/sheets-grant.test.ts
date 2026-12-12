import assert from "node:assert/strict";
import test from "node:test";
import {
  getGoogleWorkbookWriteToken, getGoogleSheetsAccessToken, getGoogleSheetsGrant,
  WORKBOOK_FILE_SCOPE, SHEETS_READ_SCOPE,
} from "./sheets-grant";

const now = 1_795_000_000;
const account = {
  provider: "google",
  scope: "openid " + SHEETS_READ_SCOPE,
  access_token: "synthetic-sheets-token",
  expires_at: now + 3600,
  refresh_token: "never-store-this",
};

test("copies only a current Google read-only access grant", () => {
  assert.deepEqual(getGoogleSheetsGrant(account, now), {
    accessToken: account.access_token,
    expiresAt: account.expires_at,
  });
  assert.equal(getGoogleSheetsGrant({ ...account, scope: "openid" }, now), undefined);
  assert.equal(getGoogleSheetsGrant({ ...account, scope: SHEETS_READ_SCOPE + ".other" }, now), undefined);
  assert.equal(getGoogleSheetsGrant({ ...account, provider: "other" }, now), undefined);
  assert.equal(getGoogleSheetsGrant({ ...account, expires_at: undefined }, now), undefined);
  assert.equal(getGoogleSheetsGrant({ ...account, expires_at: now }, now), undefined);
});

test("requires a current Sheets grant for the configured owner", () => {
  const token = { sub: "owner", sheetsGrant: getGoogleSheetsGrant(account, now) };
  assert.equal(getGoogleSheetsAccessToken(token, "owner", now), account.access_token);
  assert.equal(getGoogleSheetsAccessToken(token, "other-user", now), undefined);
  assert.equal(getGoogleSheetsAccessToken(token, "owner", account.expires_at), undefined);
  assert.equal(getGoogleSheetsAccessToken({ sub: "owner" }, "owner", now), undefined);
  assert.equal(getGoogleSheetsAccessToken(null, "owner", now), undefined);
});

test("workbook edits require a current per-file grant for the owner", () => {
  const subject = "owner";
  const scope = account.scope + " " + WORKBOOK_FILE_SCOPE;
  const readOnly = { sub: subject, sheetsGrant: getGoogleSheetsGrant(account, now) };
  const fileGrant = { sub: subject, sheetsGrant: getGoogleSheetsGrant({ ...account, scope }, now) };
  const broadGrant = {
    sub: subject,
    sheetsGrant: getGoogleSheetsGrant({ ...account, scope: scope + " https://www.googleapis.com/auth/drive" }, now),
  };

  assert.equal(getGoogleWorkbookWriteToken(readOnly, subject, now), undefined);
  assert.equal(getGoogleWorkbookWriteToken(broadGrant, subject, now), undefined);
  assert.equal(getGoogleWorkbookWriteToken(fileGrant, "other-user", now), undefined);
  assert.equal(getGoogleWorkbookWriteToken(fileGrant, subject, account.expires_at), undefined);
  assert.equal(getGoogleWorkbookWriteToken(fileGrant, subject, now), account.access_token);
  assert.equal(getGoogleSheetsAccessToken(fileGrant, subject, now), account.access_token);
});
