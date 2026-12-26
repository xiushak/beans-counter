# Cross-system change checklist

Use [maintenance](maintenance.md) for file paths. Check both [the web app](https://github.com/xiushak/beans-counter) and [the importer](https://github.com/xiushak/beans-counting-sync) when a field crosses the workbook boundary.

| Change | Producer and storage | Consumers to verify |
| --- | --- | --- |
| New alert | Main.gs sender checks, Parsers.gs fields, Sheets.gs matching | Monthly or side ledger, review, finalization, statement comparison |
| Monthly layout | B:O inputs and AB:AC metadata, staging and late moves | Registry, P5, Budget Data A6 and AH6, detail lookup and deletion |
| Merchant category | K:N rules, Transaction Categories, vocabulary | Import fallback, effective AP:AQ, split allocations, filter choices |
| Refund status | Original and secondary evidence, Refund Links | S6 credit sign, AA7 review, monthly totals, scheduled decisions |
| Venmo treatment | Provider ID, I treatment, J link and K suggestion | Spending inclusion, manual receipts, tracker overrides, review |
| Subscription | Detection patterns and confirmed schedule | Matching, exclusions, dismissals and Checking forecast |
| Save contract | Typed payload, source revision and stable ID | Journal, receipts, retries, conflicts and shared editor |
| Range increase | Grid, validation, spill and source limits | Report bounds, importer guards, API reads, automation scans |

When adding a view, trace both the server-rendered page and API to their shared owner service. Keep chart, list and total filters consistent.

Before a migration, record old and new shapes, units, supported blanks, actual sheet IDs and last compatible readers. Test a legacy and current fixture. Stage readers before writers when necessary. Identify who owns the companion PR and who verifies the deployed version. See [testing](testing.md).
