import assert from "node:assert/strict";
import test from "node:test";
import {
  getWorkbookRefreshToken, parseRefreshedGrant, readRefreshedGrant,
  getGoogleWorkbookWriteToken, getGoogleSheetsAccessToken, getGoogleSheetsGrant,
  WORKBOOK_FILE_SCOPE, SHEETS_READ_SCOPE,
} from "./sheets-grant";

const now = 1_795_000_000;
const account = {
  provider: "google",
  scope: "openid " + SHEETS_READ_SCOPE,
  access_token: "synthetic-sheets-token",
  expires_at: now + 3600,
  refresh_token: "synthetic-refresh-token",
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

test("refresh credentials are scoped to the owner and the narrow workbook grant", () => {
  const scope = account.scope + " " + WORKBOOK_FILE_SCOPE;
  const grant = getGoogleSheetsGrant({ ...account, scope }, now);
  assert.equal(getWorkbookRefreshToken({ sub: "owner", sheetsGrant: grant }, "owner"), account.refresh_token);
  assert.equal(getWorkbookRefreshToken({ sub: "someone-else", sheetsGrant: grant }, "owner"), undefined);
  assert.equal(getWorkbookRefreshToken({ sub: "owner", sheetsGrant: getGoogleSheetsGrant(account, now) }, "owner"), undefined);
  const broad = getGoogleSheetsGrant({ ...account, scope: scope + " https://www.googleapis.com/auth/gmail.modify" }, now);
  assert.equal(getWorkbookRefreshToken({ sub: "owner", sheetsGrant: broad }, "owner"), undefined);

  const refreshed = { token_type: "Bearer", access_token: "new-token", expires_in: 3600 };
  assert.deepEqual(parseRefreshedGrant({ ...refreshed, scope }, now), { accessToken: "new-token", expiresAt: now + 3600 });
  assert.equal(parseRefreshedGrant({ ...refreshed, scope: SHEETS_READ_SCOPE }, now), undefined);
  assert.equal(parseRefreshedGrant({ ...refreshed, expires_in: 0 }, now), undefined);
});

test("a failed refresh distinguishes a revoked grant from service failures", async () => {
  const revoked = Response.json({ error: "invalid_grant" }, { status: 400 });
  const invalidClient = Response.json({ error: "invalid_client" }, { status: 401 });
  const throttled = Response.json({ error: "temporarily_unavailable" }, { status: 429 });
  const upstream = Response.json({ error: "invalid_grant" }, { status: 503 });

  assert.deepEqual(await readRefreshedGrant(revoked, now), { kind: "denied" });
  for (const response of [invalidClient, throttled, upstream, new Response("bad gateway", { status: 502 })]) {
    assert.deepEqual(await readRefreshedGrant(response, now), { kind: "unavailable" });
  }
});

test("a successful refresh must include a valid token and retain workbook scopes", async () => {
  const refreshed = { token_type: "Bearer", access_token: "new-token", expires_in: 3600 };

  assert.deepEqual(await readRefreshedGrant(Response.json(refreshed), now), {
    kind: "granted", grant: { accessToken: "new-token", expiresAt: now + 3600 },
  });
  assert.deepEqual(await readRefreshedGrant(Response.json({ ...refreshed, scope: SHEETS_READ_SCOPE }), now), { kind: "denied" });
  assert.deepEqual(await readRefreshedGrant(Response.json({ ...refreshed, scope: null }), now), { kind: "unavailable" });
  assert.deepEqual(await readRefreshedGrant(new Response("malformed JSON"), now), { kind: "unavailable" });
});

test("auth redirects allow only safe relative paths or the exact base origin", async () => {
  const { resolveAuthRedirect } = await import("./sheets-grant");
  const baseUrl = "https://beans.example";
  assert.equal(resolveAuthRedirect("/settings", baseUrl), "https://beans.example/settings");
  assert.equal(resolveAuthRedirect("https://beans.example/review", baseUrl), "https://beans.example/review");
  for (const bad of ["//evil.example", "/\\evil.example", "https://evil.example/review", "not a url"]) {
    assert.equal(resolveAuthRedirect(bad, baseUrl), baseUrl);
  }
});

test("clearCachedGoogleAccessToken forces a fresh token exchange after sign-out", async (t) => {
  const { clearCachedGoogleAccessToken, refreshGoogleAccessToken } = await import("./sheets-oauth");
  const originalFetch = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = async () => {
    calls++;
    return Response.json({ token_type: "Bearer", access_token: `token-${calls}`, expires_in: 3600 });
  };
  t.after(() => {
    clearCachedGoogleAccessToken();
    globalThis.fetch = originalFetch;
  });

  clearCachedGoogleAccessToken();
  assert.deepEqual(await refreshGoogleAccessToken("client", "secret", "refresh"), { kind: "granted", accessToken: "token-1" });
  assert.deepEqual(await refreshGoogleAccessToken("client", "secret", "refresh"), { kind: "granted", accessToken: "token-1" });
  assert.equal(calls, 1);

  clearCachedGoogleAccessToken();
  assert.deepEqual(await refreshGoogleAccessToken("client", "secret", "refresh"), { kind: "granted", accessToken: "token-2" });
  assert.equal(calls, 2);
});

test("clearing mid-refresh detaches in-flight requests and caches only the post-clear exchange", async (t) => {
  const { clearCachedGoogleAccessToken, refreshGoogleAccessToken } = await import("./sheets-oauth");
  const originalFetch = globalThis.fetch;
  const pending: ((response: Response) => void)[] = [];
  globalThis.fetch = () => new Promise<Response>((resolve) => {
    pending.push(resolve);
  });
  t.after(() => {
    clearCachedGoogleAccessToken();
    globalThis.fetch = originalFetch;
  });

  clearCachedGoogleAccessToken();
  const first = refreshGoogleAccessToken("client", "secret", "refresh");
  assert.equal(pending.length, 1);

  clearCachedGoogleAccessToken();
  const second = refreshGoogleAccessToken("client", "secret", "refresh");
  assert.equal(pending.length, 2);

  pending[1](Response.json({ token_type: "Bearer", access_token: "token-2", expires_in: 3600 }));
  assert.deepEqual(await second, { kind: "granted", accessToken: "token-2" });

  pending[0](Response.json({ token_type: "Bearer", access_token: "token-1", expires_in: 3600 }));
  assert.deepEqual(await first, { kind: "granted", accessToken: "token-1" });

  assert.deepEqual(await refreshGoogleAccessToken("client", "secret", "refresh"), { kind: "granted", accessToken: "token-2" });
  assert.equal(pending.length, 2);

  clearCachedGoogleAccessToken();
  const third = refreshGoogleAccessToken("client", "secret", "refresh");
  assert.equal(pending.length, 3);
  clearCachedGoogleAccessToken();
  pending[2](Response.json({ token_type: "Bearer", access_token: "token-3", expires_in: 3600 }));
  assert.deepEqual(await third, { kind: "granted", accessToken: "token-3" });

  const fourth = refreshGoogleAccessToken("client", "secret", "refresh");
  assert.equal(pending.length, 4);
  pending[3](Response.json({ token_type: "Bearer", access_token: "token-4", expires_in: 3600 }));
  assert.deepEqual(await fourth, { kind: "granted", accessToken: "token-4" });
});
