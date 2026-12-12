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

## Command inbox

For corrections, review decisions, saved charts, and sync, open **Settings** in the live app and select **Connect command access**. The app asks for Google’s per-file `drive.file` scope and uses it to create and append requests to a separate private inbox. The budgeting workbook reads still use the existing Google session. You can list `https://www.googleapis.com/auth/drive.file` under Data Access for the same OAuth client.

Use [the Apps Script setup](apps-script/README.md) to install and test the owner-run worker on a private copy before enabling commands. Configure the inbox ID and signing secret in Production only, and leave the command allowlist empty until the corresponding worker action has passed verification. An expired write grant can be reconnected in **Settings**.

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
  lib/auth/sheets-grant.test.ts lib/reports/monthly.test.ts
node --test "$report_test_dir/auth/sheets-grant.test.js" "$report_test_dir/reports/monthly.test.js"
```

The dashboard and `GET /api/v1/reports/monthly?month=YYYY-MM` share the same reporting service. Verify the live dashboard from a trusted browser using your owner account, a signed-out session, and a second Google account. Check that a closed month matches the workbook's two report definitions before reconciling posted activity against an independent control total. Card alert totals can include charges whose posting is unverified.
