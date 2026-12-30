# Beans Counter

Read [CONTRIBUTING.md](CONTRIBUTING.md) for setup, tests and PRs. Use the [agent bootstrap](docs/agent-bootstrap.md) for new assignments and [role guide](docs/agent-roles.md) for parallel work. Check [architecture](docs/architecture.md), [dependencies](docs/dependencies.md) and [decisions](docs/decisions/README.md) before changing shared contracts.

A private budgeting dashboard backed by Google Sheets, with optional editing for the configured workbook. Overview shows net budget spending, its daily running total, spending by category and card, and the contributing transactions. The monthly report API also provides gross card charges and card subtotals.

See [Themes](docs/themes.md) to customize Default and Watercolor or add a new theme.

See [the maintenance guide](docs/maintenance.md) for cross-repository dependencies, workbook compatibility and recovery. Read [AGENTS.md](AGENTS.md) before making changes.

## Display preferences

Open **Settings → Display preferences**, make your changes and choose **Save display preferences**. Changes apply to this browser and persist across sign-out. Category budgets and transaction visibility have their own controls. Clearing site data removes these preferences.

| To change | Choose |
| --- | --- |
| Where you land after sign-in | Overview, Transactions or Charts. Direct links keep their destination. |
| Transaction timestamps | A time zone, a written or numeric date and a 12-hour or 24-hour clock |
| Transaction lists | Comfortable or Compact spacing and 25, 30, 50 or 100 rows per page |
| Overview charts | A grouping threshold and labels showing dollars, percentages or both |
| Overview layout | Check panels to show them and use the arrows to change their order |
| Spending alerts | A monthly dollar threshold for the full month’s net spending before filters |
| Privacy mode | Conceal financial pages until you choose **Show financial details**. Settings stays accessible. |

Set a grouping percentage for both Overview charts and a transaction time zone in this browser. Two or more slices strictly below the threshold (default 3%) form Other. Set it to 0 to show every slice. Transaction times default to Eastern. Date-only entries stay unchanged, and ambiguous or nonexistent Eastern times retain their ET label. Display changes leave workbook dates, filters and reporting periods intact.

The alert appears on Overview when spending reaches or exceeds the threshold. Blank or zero turns it off. Privacy mode leaves access permissions unchanged. Lists default to 30 rows. Larger pages keep the [manual settlement limit](docs/payments.md#coverage-and-settlement) of 30 charges per save.

### Budgets and transaction visibility

In Settings, use Category budgets to add, update or remove a recurring monthly USD limit. Use the exact category name from Overview. The category includes all its subcategories. Overview compares the selected month’s full net category totals to that month’s limits, including refunds and split allocations. Choose **Effective month** to change a limit starting this month or later. A change or removal applies until the next scheduled change for that category. Earlier months retain their limits. Older browser preferences supply the baseline for months predating the first change. Limits overwritten before this feature cannot be reconstructed. Expand **Budget history and scheduled changes** to see saved dates and amounts. For example, $60 in purchases and a $10 credit count as $50 spent. With a $45 limit, Overview shows $5 over budget even when you filter to a different category.

Open transaction details from the row menu or a transaction link and choose **Hide transaction**. To reverse it, check **Show hidden rows on this page**, reopen the details and choose **Unhide transaction**. Settings also provides **Unhide all transactions**. The browser stores transaction keys. Hiding applies after pagination and only to linked rows in the active Transactions results and Overview breakdown. It leaves the workbook, result counts, spending totals, Review and payment tools unchanged. Direct links still work.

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

Google’s read-only scope covers the spreadsheets the owner can access. Beans Counter requests bounded ranges from the configured workbook. Live sign-in requests offline access from Google. The app encrypts the short-lived access token in the HttpOnly session cookie. It retains a refresh token in that cookie only when Google supplies one with the per-file workbook editing grant.

Keep preview environments on fixtures. A preview that needs interactive sign-in needs its own auth configuration and registered callback. When Vercel supplies `VERCEL_ENV=preview`, the app blocks live reads and only requests identity from Google.

Sign out to clear the current browser's session. Rotate `AUTH_SECRET` in the deployment to invalidate all existing app sessions.

## Direct workbook edits

Enable the Google Drive and Google Picker APIs in the sign-in client’s Cloud project, and add `https://www.googleapis.com/auth/drive.file` under Google Auth Platform → Data Access. Add the canonical app origin as an authorized JavaScript origin on the OAuth client. Use a Picker API key restricted to the app’s origin and the Google Picker API. Set the following environment variables for the app.

| Variable | Value |
| --- | --- |
| `GOOGLE_CLOUD_PROJECT_NUMBER` | Numeric Cloud project number of the OAuth client and Picker key |
| `GOOGLE_PICKER_API_KEY` | Browser API key for Google Picker |
| `BUDGET_RECORD_ID_COLUMN` | Set to `AB` for transaction correction IDs after the private-copy test below |

Under **Settings**, select the configured workbook in Google Picker and enable editing with the same Google account. After first setup, choose **Reconnect an already selected workbook** if Google needs a new authorization. Beans Counter uses a retained refresh token to renew access during a signed-in session.

Run **Prepare edit tabs** in Settings after upgrading to create the Subscription Links and Subscription Dismissals tabs alongside the audit, review, chart, transaction reimbursement, and transaction deletion tabs. Subscriptions writes confirmed entries to Bills & Subscriptions A7:J200 and reads detection evidence from L7:V200. Use distinct service names. The schedule uses Money in or Money out, a positive estimate, a supported frequency and a next date. Checking entries feed the forecast. Card entries use Category Settings D25:D60. Keep status formulas and Checking Cash Flow references through row 200. Exact merchant names match regardless of amount or capitalization, and charges also follow the merchant patterns in Bills & Subscriptions L7. Keep those patterns in sync with lib/planning/matching.ts. Manual links and exclusions use the service name and verified transaction ID. Deleting a schedule entry keeps the transactions and exposes any matching detection again.

Open a card charge, completed Venmo expense, posted direct checking withdrawal or manual expense. Choose **Create or link subscription** and select an existing bill or **Create new**. For a new schedule, check the estimate, cadence, next date and account before choosing **Create and link payment**. For an existing schedule, choose **Link to existing subscription**. You can also link or unlink under **Subscriptions → Confirmed schedule → Transactions**. A confirmed link teaches the app to recognize later payments with the same merchant, source and account. Ambiguous matches need a manual choice.

Checking expenses support category overrides, signed splits and reversible removal from spending. The bank ledger and balance remain intact. Manual purchases and checking expenses can receive reimbursements and match same-account refunds. To record an unreported refund, use **Add manual expense**, check **Refund on this account** and enter the original account label. Check for an existing credit first. See [expense links and storage](docs/decisions/0005-checking-subscriptions.md).

The app suggests recurring checking expenses after three regularly spaced payments. It excludes payoffs, transfers, generic withdrawals and unposted entries. Checking history uses the same price changes, monthly totals and exclusions as card history. See [checking subscriptions](docs/decisions/0005-checking-subscriptions.md) for matching rules and rollback.

Under **Detected recurring charges**, choose **Dismiss charge** and a reason. Both reasons hide suggestions for that service until you choose **Restore** under **Dismissed charges**. The app stores the service and reason in Subscription Dismissals A2:B5001. Restoring a service makes it eligible for suggestions again if it still appears in detection evidence and has no confirmed schedule entry. Dismissal leaves transactions, formulas and manual links intact.

Settings checks subscription headers, dropdowns and cash flow references when workbook editing is connected. The optional Refund Links tab supplies bidirectional evidence in transaction details. A:H remains readable. The shared dialog can confirm, move and unlink full or partial credits with the verified A:K layout. See [refund evidence](docs/refunds.md).

Chart layouts and review decisions save directly. In **Transaction review**, an exact merchant rule can set the category and optional subcategory for past and future matches. The workbook's existing rule table applies the rule.

Keep `BUDGET_RECORD_ID_COLUMN` unset in production until a test on a private workbook copy confirms that the Gmail importer preserves the association between transactions and columns AB and AC during late arrivals and month rollover. When transaction row editing is enabled with `BUDGET_RECORD_ID_COLUMN=AB`, column AB holds a literal UUID and AC records `Edited` on corrections. Change History records the before and after values in the same save. Run **Assign missing transaction IDs** to backfill new monthly rows if needed. Move complete rows if manually sorting, and coordinate direct structural changes with web saves.

Open a charge and select **Expect reimbursement** if needed. Choose **Add a receipt** to find card credits, Venmo or checking receipts. Add one or more receipts and enter each share. Save the charge, then use any remaining balance on another purchase. Unlinking one receipt preserves the others and manual payments. See [sharing receipts](docs/receipt-allocations.md).

The transaction dialog uses existing workbook reimbursement balances until you save a manual amount. Manual amounts go into the `Transaction Reimbursements` tab and drive the app’s **Reimbursements** totals. If the workbook balance changes while the dialog is open, reload the balance before saving. Monthly net spending combines workbook allocations and eligible posted checking expenses. Reimbursement tracking is separate. The dialog displays the original merchant, transaction date, and ET time as read-only fields while importer behavior for those corrections remains unverified.

**Delete transaction** records a reversible exclusion in the `Transaction Deletions` tab created by **Prepare edit tabs**. The app enables deletion only when the canonical transaction has a unique Gmail ID and both spending reports match the source. The gross report must have a verified Gmail link in `Budget Data!I` under `Gmail source`, `Gmail URL`, or `Email`. The app rechecks the transaction shown in the confirmation before saving. Open **Deleted transactions** to restore the record even if its source row has moved, is ambiguous, or is missing. The original workbook rows and reimbursement records are retained.

The owner-installed Gmail import and its schedule are managed in their original Apps Script project.

## Checks

Run these commands after `npm ci`. The type check generates Next.js route types first, and the test suite uses synthetic data.

```sh
npm run lint
npm run typecheck
npm test
npm run build
```

The dashboard and `GET /api/v1/reports/monthly?month=YYYY-MM` share the same reporting service. Verify the live dashboard from a trusted browser using your owner account, a signed-out session, and a second Google account. Compare closed-month gross charges with the workbook and reconcile app net spending against allocations plus eligible checking expenses before reconciling posted activity against an independent control total. Card alert totals can include charges whose posting is unverified.

## Overview cash flow

See [monthly spending versus checking](docs/decisions/0002-overview-periods.md) for a worked example and [reconciliation troubleshooting](docs/maintenance.md#checking-balance-troubleshooting) for discrepancies.

The owner-only Overview reads Checking Cash Flow A3:E66 and H6:L50006 plus Bills & Subscriptions A6:J200 separately from monthly spending. Actual follows the selected report month. Past months read only posted checking activity and hide estimates. The current Pacific month includes actuals through today. The rolling estimate covers today and 29 more days, including next month when applicable. The balance chart starts today. Use a verified closing balance in B4 and its date in E4. Older snapshots can be rolled forward, subject to alert coverage.

Include a **Checking** schedule named Paycheck, Payroll, Salary or Payday for the pre-payday low. Use matching descriptions on plans and posted bills. The view uses daily workbook inflows and outflows where available, expands the same six frequencies for detail and uncovered dates, and matches a unique name and signed amount within three days. Payroll names and amounts may vary. Older pending receipts trigger review without canceling scheduled pay. Posted items already covered by B4 still retire estimates. Supported Early Pay Day deposits post on availability. Older Planned rows with an “Available pending” prefix remain separate until reconciled. Conflicting transaction identities suppress calculated balances. Stale pending activity suppresses the projection but leaves the posted balance available. Lows compare the opening balance with daily closes, excluding payday itself for the pre-payday figure. They cannot predict intraday ordering.

Venmo receipts and card purchases never feed the checking balance directly. Record a bank transfer or card payment in checking once. Linked Venmo reimbursements reduce Net paid in Reimbursements. The app adds posted checking expenses to net reporting and transaction search without modifying Budget Data or gross card charges. Transfers, Venmo funding, generic unclassified withdrawals and card payoffs stay out of net spending. This view cannot infer missed bank alerts or a recurring paycheck from an isolated deposit.

The checking reader permits 50,000 activity rows. Sheets trims trailing blanks. The importer grows the forecast range in blocks within this limit. Deploy this reader before enabling the expanded importer. Rolling back the reader hides later rows but does not delete data.

Overview flags possible partial data after 14 consecutive days without records in a closed month. Spending uses unfiltered contributions and checking uses posted activity. Quiet periods can be legitimate. Shorter gaps can still hide missing alerts. Empty checking totals display a dash.

Overview groups posted checking debits by description. Card payments, Venmo, transfers and generic withdrawals stay outside direct spending. Checking balance changes include all posted movements. Monthly Summary shows posted income, net spending, savings (income less all net spending for the month), and savings rate (savings divided by income). Monthly Summary is unfiltered. Filters narrow spending in Spending Insights and the breakdowns. The trend still includes all recognized income. **What’s changed?** compares net spending over matching days in consecutive months. It uses today’s Pacific date for the open month and caps both periods at the shorter month’s last day. Expand any category or merchant to inspect the signed contributions on both sides. Each period needs at least one recorded net ledger row. The previous full calendar month remains a separate comparison. Spending Insights shows trends and breakdowns. Checking Account separates upcoming withdrawals and projected balances from collapsed posted activity and withdrawal details. Historical months omit projections.

Overview and the Money conveyor share recurrence rules. Overview shows the next scheduled deposits beyond the 30-day horizon separately. They do not affect the forecast. Past scheduled deposits without a matching checking entry are flagged for review.

Calculated checking balance treats B4 as the closing balance on E4 and adds deduplicated posted checking movements strictly after E4 through today. The forecast starts at that calculated amount. Expand the balance to audit each step. Missing alerts can cause drift. Reconcile by entering a new closing balance and date together.

### Checking estimates and controls

- Reconcile using a verified closing amount and date. The app compares your input with the running ledger, checks the prior snapshot and writes only B4 and E4 plus the usual audit row. The current balance must include the entire closing day. Fixture mode previews the difference without writing. Concurrent edits made directly in Sheets are outside the app lock.
- To recognize an external receipt with an unfamiliar description, prefix its checking notes with `Income | ` while preserving the reference and URL. This does not override transfer, refund, Venmo or reimbursement descriptions. Review ambiguous deposits before marking them.
- The minimum buffer is a browser preference in dollars, initially zero. Estimated safe spending is the lowest projected balance less that buffer, floored at zero. Unresolved activity, missing expected items or an anchor older than 30 days suppress this figure. Missed alerts and unrecorded obligations still matter.
- A possible card payment is an estimate based on observed current-month gross charges after a recent payment, projected to the next monthly payment date. The app skips ambiguous issuer matches and known plans. This reserve affects the displayed forecast only. It cannot determine a statement balance, interest, payment terms, credits or earlier unobserved charges.
- Select a donut slice to drill into transactions. Use the legend to inspect values or expand small shares. Hover over the trend or use arrow keys for daily details.

## Transaction editing and review

Open **Review** for the action center. It links card and Venmo decisions, possible duplicate expenses, open repayments, checking exceptions and statement comparison. A missing feed shows as unknown. Expand **Sync history** to see recorded nightly review outcomes, elapsed time and counts. The separate import status shows the latest snapshot from Apps Script. It does not retain each import run.

- [Bulk editing and merchant rules](docs/bulk-editing.md) covers selection, impact previews, partial saves and retry.
- [Manual expenses and duplicate review](docs/decisions/0004-manual-spending.md) describes the app-owned ledger, included reports and recovery.
- Expand **Transaction timeline** in the shared details view for linked purchases, refunds, repayment shares, and identifiable app edits. Receipt amounts without timestamps appear separately. Changes made directly in Sheets and aggregate operations without transaction IDs cannot be reconstructed.
- The [feature plan](docs/workspace-plan.md) lists acceptance checks for the combined changes.


- With write access, the memo pencil uses the existing correction editor. When no direct editor is available, a unique verified email or checking identity supports an app memo. The first save creates Transaction Memos A:C with ID, literal memo and revision. These app memos take precedence in details and search. This does not enable monthly row writes.
- Venmo Spending uses the shared category catalog and saves category and subcategory in G:H. Regular review opens the existing transaction editor. Category creation and assignment remain separate saves.
- Transaction Reimbursements B accepts the literal Deleted to suppress a tracked balance without changing its source payments. Restore workbook tracking from the purchase. This restores the linked workbook balance, not a previous manual override. Column E holds a legacy receipt ID or the Reimbursement Allocations table marker. See [sharing a receipt](docs/receipt-allocations.md) for column F, receipt limits, review and rollback.
- Deploy this reader before using the new reimbursement actions. Older readers cannot interpret Deleted or external references. Before rolling back, restore workbook tracking and unlink external credits with the new reader. App-only memos remain stored but invisible to older readers.

## Reading the subscription views

| View | What to look for |
| --- | --- |
| Renewal clothesline | Choose 7, 14 or 30 days to total upcoming expenses. Select a bill for its same-day total. Follow past dates to check stale schedules. |
| Subscription garden | Compare estimated annual cost, largest first. Plant size reflects linked charge history. A flower marks a yearly plan. |
| Money conveyor | Select a payment to see the scheduled money in, money out and net change on that account through the selected date. |

The clothesline uses recorded expense dates. The conveyor advances recurring schedules, skips clearly posted checking occurrences and counts the next occurrence of each plan once. The garden multiplies the renewal amount by 52, 26, 12, 4 or 1 according to frequency. Variable amounts appear separately. Use Overview for a checking projection with repeated occurrences.

Open **Transactions** under a recurring expense or detected service for its recorded cost history. Monthly totals include eligible linked charges and signed credits through today, including estimates and pending credits. Manual links and exclusions override merchant matching. Unlink an unrelated purchase to recalculate the history. Amount changes compare consecutive charge dates with a single eligible charge on each date. The latest change is flagged as a possible price increase or drop. Tax, discounts or a different purchase can also explain a change. Annual impact assumes the amount difference repeats at the recorded frequency. These comparisons never update the confirmed schedule.
