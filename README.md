# Beans Counter

A private, read-only budgeting dashboard backed by Google Sheets. It shows gross card charges and net budget spending separately, with card subtotals and the rows that contribute to each total.

## Local setup

1. Install dependencies with `npm ci`.
2. Copy `.env.example` to `.env.local`. Keep `BUDGET_DATA_SOURCE=fixture` to work with synthetic data.
3. In Google Cloud, create a Web application OAuth client. Register `http://localhost:3000/api/auth/callback/google` as a redirect URI, and add your Google account as a test user if the consent screen is in testing. Set `AUTH_GOOGLE_ID` and `AUTH_GOOGLE_SECRET` from that client.
4. Set `AUTH_SECRET` to a random secret, such as the output of `openssl rand -base64 32`. Set `OWNER_GOOGLE_SUB` to your Google account's stable OpenID Connect `sub`. In the [OAuth Playground](https://developers.google.com/oauthplayground/), enter the `openid` scope, authorize as the owner, and exchange the code. In Step 3, send a GET request to `https://openidconnect.googleapis.com/v1/userinfo` and copy only the `sub` field.
5. Run `npm run dev` and sign in at [localhost:3000](http://localhost:3000).

Both the dashboard and report API require the configured owner’s Google session, including in fixture mode.

## Live workbook

1. Enable the Google Sheets API in the Google Cloud project that owns the sign-in OAuth client. Add `https://www.googleapis.com/auth/spreadsheets.readonly` under Google Auth Platform → Data Access. For an External app in Testing, add the owner’s Google account as a test user.
2. Set `AUTH_URL` to the production HTTPS origin and register its exact `/api/auth/callback/google` redirect URI. Also set the production `AUTH_SECRET`, `AUTH_GOOGLE_ID`, `AUTH_GOOGLE_SECRET`, and `OWNER_GOOGLE_SUB`.
3. Set `GOOGLE_SHEETS_SPREADSHEET_ID` to the workbook ID and `BUDGET_DATA_SOURCE=sheets` in the production server environment, then deploy.
4. Sign in as the owner and approve read-only Sheets access. Use **Connect Google Sheets** when your session needs a new grant.

Google’s read-only scope covers the spreadsheets the owner can access. Beans Counter requests bounded ranges from the configured workbook. The Google access token is short-lived and stays in the encrypted, HttpOnly app session cookie. The app requests online access and stores no refresh token.

Keep preview environments on fixtures. A preview that needs interactive sign-in needs its own auth configuration and registered callback. When Vercel supplies `VERCEL_ENV=preview`, the app blocks live reads and only requests identity from Google.

Sign out to clear the current browser's session. Rotate `AUTH_SECRET` in the deployment to invalidate all existing app sessions.

## Direct workbook edits

Enable the Google Drive and Google Picker APIs in the sign-in client’s Cloud project. Add the canonical app origin as an authorized JavaScript origin on the OAuth client. Use a Picker API key restricted to the app’s origin and the Google Picker API. In the app environment, set:

| Variable | Value |
| --- | --- |
| `GOOGLE_CLOUD_PROJECT_NUMBER` | Numeric Cloud project number of the OAuth client and Picker key |
| `GOOGLE_PICKER_API_KEY` | Browser API key for Google Picker |
| `BUDGET_RECORD_ID_COLUMN` | Reserved column such as `AB` for transaction correction IDs |

Under **Settings**, select the configured workbook in Google Picker and enable editing with the same Google account. After first setup, choose **Reconnect an already selected workbook** if Google needs a new authorization. Beans Counter renews the Google access token during a signed-in session when Google supplies a refresh grant. The refresh grant is encrypted inside the app's HTTP-only session cookie.

**Prepare edit tabs** creates the audit, review, and chart tabs. Chart layouts and review decisions save directly. In **Transaction review**, an exact merchant rule can set the category and optional subcategory for past and future matches. The workbook's existing rule table applies the rule.

Keep `BUDGET_RECORD_ID_COLUMN` unset until a private-copy test confirms that the Gmail importer preserves the association between transactions and columns AB and AC during late arrivals and month rollover. When enabled, column AB holds a literal UUID and AC records `Edited` on corrections. Change History records the before and after values in the same save. Run **Assign missing transaction IDs** to backfill new monthly rows if needed. Move complete rows if manually sorting, and coordinate direct structural changes with web saves.

The owner-installed Gmail import and its schedule are managed in their original Apps Script project.

## Checks

```sh
npm run lint
npx tsc --noEmit
npm run build
```

Run the reporting regression tests on synthetic data in a POSIX shell:

```sh
report_test_dir=$(mktemp -d)
./node_modules/.bin/tsc --module commonjs --moduleResolution node --target es2022 \
  --esModuleInterop --skipLibCheck --strict --outDir "$report_test_dir" \
  lib/*/*.test.ts
node --test "$report_test_dir"/*/*.test.js
```

The dashboard and `GET /api/v1/reports/monthly?month=YYYY-MM` share the same reporting service. Verify the live dashboard from a trusted browser using your owner account, a signed-out session, and a second Google account. Check that a closed month matches the workbook's two report definitions before reconciling posted activity against an independent control total. Card alert totals can include charges whose posting is unverified.
