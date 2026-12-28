# Maintaining Beans Counter across systems

The Next.js app reads the owner’s workbook and saves typed edits directly. [Budget Sync](https://github.com/xiushak/beans-counting-sync) imports authenticated Gmail alerts from a separate GitHub repository into a bound Apps Script project. Scheduled exception review is another writer. No polling worker is required for web edits.

## Locate the change

| Concern | Start here | Check downstream |
| --- | --- | --- |
| Reporting | [Monthly report](../lib/reports/monthly.ts) | Budget Data A:G versus S:AE, app exclusions, Overview, charts and API |
| Source identity | [Transaction data](../lib/transactions/data.ts) | AH:AW, registry, source email, corrections and deletion |
| Classification | [Merchant rules](../lib/review/merchant-rules.ts) | Category Settings, Transaction Review K:N, Transaction Categories, active splits |
| Venmo | [Decision planner](../lib/review/venmo-write.ts) | Direction, existing links, manual balances and active overrides |
| Subscriptions | [Matching](../lib/planning/matching.ts) | Bills & Subscriptions L7, schedule, links and dismissals |
| Save behavior | [Schema](../lib/workbook/schema.ts), [writer](../lib/workbook/write.ts) | Access, revision, receipt, Change History and retry |
| Shared UI | [Theme inventory](themes.md) and [interaction guide](../lib/delights/README.md) | Both themes, all shared dialog callers, keyboard and reduced motion |

## Keep identities separate

- Resolve a sheet ID by title within the selected file. A numeric gid can mean a different tab in another workbook.
- The Gmail-derived transaction ID connects normalized rows, allocations and overrides. A tab-and-row fallback can move.
- AB is a correction UUID. AC records the edit marker. A late import must move both alongside B:O and preserve P:AA.
- A request ID identifies one save intent. Preserve it and the exact payload after an uncertain response. A different edit needs a new ID. Compare current evidence or revision before committing.

## Reconcile before changing the calculation

Use a synthetic $100 charge split into $60 and $40. The normalized view has one charge. Ready allocations have two rows totaling $100. A qualifying $20 pending refund makes net spending $80 and leaves gross charges at $100. The matching posted alert must not subtract another $20. A reimbursement affects the tracker separately. A checking payoff is an account movement.

Check the actual S6 and Transaction Review AA7 formulas on the selected file. Older test workbooks can handle pending credits differently. Compare report IDs, filters, deletions and date boundaries before changing a parser. Preserve the difference between a missing result and a zero.

## Change a workbook contract

1. Identify the authoritative input, units, key, expected headers, spill ranges, read bounds and validators. Verify the test file independently from production.
2. Support the old and new shapes while writers transition. The first linked save extends Transaction Reimbursements A:D or A:E to A:F and creates Reimbursement Allocations if absent. Check [legacy and shared claims](receipt-allocations.md#nightly-review-and-recovery) before changing any receipt decision. An unexpected populated column requires investigation.
3. Update affected readers, import staging, formulas, tests and scheduled instructions together. Use a private copy for migration tests. Keep fixtures synthetic.
4. Test the first and last valid rows, overflow, partial migration, repeated request, stale revision, missing grant, late insertion and rollover as applicable.
5. Document deployment order, the last compatible reader and how to reconcile any rows already written. A code rollback alone cannot repair data.

## Protect owner access

Use server-side owner checks for every route, including fixtures. Preserve the configured workbook target, same-origin checks, per-file authorization and bounded reads. Keep raw Google errors, session data and financial evidence out of logs. The [web lease](../lib/workbook/sheets.ts) is separate from the importer’s script lock. Coordinate structural edits.

## Review and documentation

Follow [AGENTS.md](../AGENTS.md) and [setup and checks](../README.md). Record what ran, what could not run and what remains unverified. Update the relevant Markdown and, when available, the private Budgeting Drive index and guides. Use 07 for decisions, 08–10 for schema and classification, 11–12 for access and process, and 13–17 for operational changes. Keep private file URLs and live snapshots in Drive.

## When app totals differ from Sheets

1. Match dates, filters and deleted transactions first. Compare gross card charges separately. For app net spending, start with the signed AE allocations and add the expenses selected by [checking.ts](../lib/transactions/checking.ts). The [report reader](../lib/transactions/deletion-workbook.ts) adds these rows in memory. Do not recreate them in the monthly tabs.
2. Check the signed amount in Checking Cash Flow J and status in K. A posted expense is positive in spending and negative in cash flow. Transfers and card payments affect cash only. A generic Withdrawal needs classification. Use the confirmation or summary item reference to distinguish separate movements in one email.
3. Use the selected Pacific month for actuals. Show a rolling 30-day projection only for the current month. Actual includes posted entries through today. Estimate adds available pending entries and remaining plans. For the balance line, only apply postings after E4 to B4. Distinguish the app’s three-day plan match from the importer’s seven-day Early Pay Day window and four-day ordinary posting guard.
4. For a missing repayment, inspect the [receipt candidates](../lib/transactions/reimbursement-credits.ts). Check the purchase date, amount, native Venmo links, linked refunds, all receipt shares and other payments. A partial app claim blocks native reassignment even when the original Venmo row remains in Review. A Venmo cash-out is a transfer. Delete reimbursement suppresses tracking, including a partial payment. Restore workbook tracking returns to the calculated balance. Neither action deletes the purchase.
5. For a missing memo, check [app memos](../lib/transactions/memos.ts) before the monthly Memo cell. The fallback requires a unique verified source. A saved empty memo also takes precedence. Preserve A:C when copying a workbook.

## Checking balance troubleshooting

1. Confirm the file and data source. A fixture preview cannot save. Use an isolated copy for write tests.
2. Compare the last bank close with B4 and E4. Expand Calculated balance. Compare signed posted rows strictly after E4, including those from earlier months. Today’s closing snapshot includes all of today’s postings. Use a completed closing day to avoid missing later same-day activity.
3. For unexpected income, compare the posting, category evidence and original confirmation. Keep a transfer or reimbursement out of income. An unmatched scheduled deposit is a warning. A stale pending notice cannot settle a plan.
4. For a missing forecast, inspect conflicting references, invalid schedules, duplicate plans and workbook daily totals. Compare schedule dates with the original anchor, including February and cross-year paydays. The app counts an exact signed amount and matching description within three days. Recognized payroll allows different amounts and payroll descriptions.
5. Before saving, compare the difference for the chosen closing date. The server checks the prior snapshot, rejects formula targets and writes B4 and E4 in one batch with Change History. On an uncertain result inspect the audit record and both values before retrying. The web lease cannot serialize direct spreadsheet edits.
