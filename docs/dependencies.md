# Cross-system change checklist

Use [maintenance](maintenance.md) for file paths. Check both [the web app](https://github.com/xiushak/beans-counter) and [the importer](https://github.com/xiushak/beans-counting-sync) when a field crosses the workbook boundary.

| Change | Producer and storage | Consumers to verify |
| --- | --- | --- |
| New alert | Main.gs sender checks, Parsers.gs fields, Sheets.gs matching | Monthly or side ledger, review, finalization, statement comparison |
| Monthly layout | B:O inputs and AB:AC metadata, staging and late moves | Registry, P5, Budget Data A6 and AH6, detail lookup and deletion |
| Merchant category | K:N rules, Transaction Categories, vocabulary | Import fallback, effective AP:AQ, split allocations, filter choices |
| Refund status | Original and secondary evidence, Refund Links | S6 credit sign, AA7 review, monthly totals, scheduled decisions |
| Venmo treatment | Provider ID, I treatment, J link and K suggestion | Spending inclusion, manual receipts, tracker overrides, review |
| Checking withdrawal | Bank confirmation or summary item, signed amount in J and status in K | Posted ledger, monthly spending eligibility, checking trend and 30-day projection |
| App memo | Transaction Memos A:C or the verified monthly Memo field | Unique source, revision, literal text, search and detail |
| Repayment | Reimbursements, Venmo Activity J, Transaction Reimbursements B:F, Reimbursement Allocations A:D | Web review, receipt eligibility, deletion and restore |
| Recorded close | Owner edit `checking.reconcile` updates B4 and E4 with Change History | Ledger starts strictly after E4. Check stale values, formulas, date boundaries and missing evidence |
| Income | Verified posting, signed amount and description or explicit Income field in L | Monthly Summary, daily savings, review status, pending replacement and conveyor |
| Card reserve | Current-month gross charges after a recent identifiable payoff | Forecast only. Verify no second withdrawal when a payment is scheduled |
| Subscription | Detection patterns, confirmed schedule, Subscription Links and optional Expense Subscription Links | Exclusive payments, merchant aliases, cost history, exclusions, dismissals and Checking forecast |
| Non-card expenses | Checking Cash Flow H:L, Manual Transactions A:K and Expense Details A:E | Net contributions, signed splits, transaction details, refund matching, reimbursement tracking and soft deletion |
| Save contract | Typed payload, source revision and stable ID | Journal, receipts, retries, conflicts and shared editor |
| Range increase | Grid, validation, spill and source limits | Report bounds, importer guards, API reads, automation scans |

When adding a view, trace both the server-rendered page and API to their shared owner service. Keep chart, list and total filters consistent.

Before a migration, record old and new shapes, units, supported blanks, actual sheet IDs and last compatible readers. Test a legacy and current fixture. Stage readers before writers when necessary. Identify who owns the companion PR and who verifies the deployed version. See [testing](testing.md).
