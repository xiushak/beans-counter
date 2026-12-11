# Beans Counter

A private budgeting workspace backed by Google Sheets. It shows gross card charges and net budget spending separately and provides transaction search, sync and review controls, and configurable spending charts.

## Local setup

1. Install dependencies with `npm ci`.
2. Copy `.env.example` to `.env.local`. Keep `BUDGET_DATA_SOURCE=fixture` to work with synthetic data.
3. In Google Cloud, create a Web application OAuth client. Register `http://localhost:3000/api/auth/callback/google` as a redirect URI, and add your Google account as a test user if the consent screen is in testing. Set `AUTH_GOOGLE_ID` and `AUTH_GOOGLE_SECRET` from that client.
4. Set `AUTH_SECRET` to a random secret, such as the output of `openssl rand -base64 32`. Set `OWNER_GOOGLE_SUB` to your Google account's stable OpenID Connect `sub`. In the [OAuth Playground](https://developers.google.com/oauthplayground/), enter the `openid` scope, authorize as the owner, and exchange the code. In Step 3, send a GET request to `https://openidconnect.googleapis.com/v1/userinfo` and copy only the `sub` field.
5. Run `npm run dev` and sign in at [localhost:3000](http://localhost:3000).

The app uses Google sign-in for identity only. Both the dashboard and report API require the configured owner's session, including in fixture mode.

## Live workbook

1. Enable the Google Sheets API for a Google Cloud project and create a dedicated service account.
2. Share the budgeting workbook with that service account as **Viewer**. Grant access to the workbook directly.
3. In the production host's server-side environment, set `BUDGET_DATA_SOURCE=sheets`. Set `GOOGLE_SHEETS_SPREADSHEET_ID` to the workbook ID. Store the full service account credential JSON as the production secret `GOOGLE_SHEETS_CREDENTIALS_JSON`.
4. Set `AUTH_URL` to the production HTTPS origin and register its exact `/api/auth/callback/google` redirect URI. Also set the production `AUTH_SECRET`, `AUTH_GOOGLE_ID`, `AUTH_GOOGLE_SECRET`, and `OWNER_GOOGLE_SUB`.

Keep preview environments on fixtures and exclude production workbook credentials from them. A preview that needs interactive sign-in needs its own auth configuration and registered callback. Live reads are also blocked when Vercel supplies `VERCEL_ENV=preview`. The monthly report only reads bounded ranges under a read-only Sheets scope.

Sign out to clear the current browser's session. Rotate `AUTH_SECRET` in the deployment to invalidate all existing app sessions.

## Commands and saved settings

The optional command path keeps the service account a Viewer on the ledger. Grant it Editor only on a separate private command inbox. The app signs typed requests to that inbox and an owner-authorized Apps Script worker validates and applies them. See [worker setup and cutover](apps-script/README.md) before setting `BUDGET_INBOX_SPREADSHEET_ID`, `BUDGET_COMMAND_SECRET`, `BUDGET_RECORD_ID_COLUMN`, or the comma-separated `BUDGET_COMMAND_ENABLED_TYPES` in production. All four can stay blank for read-only operation. Previews and fixture mode disable live commands. The allowlist declares which worker functions the app may request. Verify the matching worker configuration before enabling each capability.

Start with a copy of the ledger and its own inbox. Validate that a transaction can be resolved by its immutable record ID, an old edit conflicts, a duplicate submission returns the original result, and the audit records the change. Search works on existing records. Corrections require explicitly provisioned IDs and support category, subcategory, tags, and memo.

Sync buttons require owner-installed adapters for the existing workflows. The review queue reads existing workbook items and decisions record dispositions and notes. Approval alone does not change a financial field. For AI integration, agree on the fields and retention policy before installing a proposal-only adapter. Chart settings can be explored without an inbox. Saved charts use the same worker and are persisted in the workbook.

## Checks

```sh
npm run lint
npx tsc --noEmit
npm run build
```

Run the application and Apps Script regression tests on synthetic data in a POSIX shell:

```sh
test_dir=$(mktemp -d)
./node_modules/.bin/tsc --module commonjs --moduleResolution node --target es2022 \
  --esModuleInterop --skipLibCheck --strict --outDir "$test_dir" \
  lib/*/*.test.ts
node --test "$test_dir"/*/*.test.js apps-script/tests/*.test.mjs
```

The dashboard and `GET /api/v1/reports/monthly?month=YYYY-MM` share the same reporting service. Verify the live dashboard from a trusted browser using your owner account, a signed-out session, and a second Google account. Check that a closed month matches the workbook's two report definitions before reconciling posted activity against an independent control total. Card alert totals can include charges whose posting is unverified.
