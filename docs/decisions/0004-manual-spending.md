# 0004 - Manual spending and duplicate review

Proposed December 29, 2026 for the Beans Counter web app.

## Recording an expense

Use Transactions > Add manual expense for a cash purchase or a missed alert. Choose the actual date and an existing category, or create a category inline. The account label identifies where you spent the money. Select the expense to edit its fields or delete it. Use Deleted transactions > Review and restore to bring it back. The app requires owner sign-in and workbook editing access. Sample mode is read-only.

Each active entry contributes once to net spending, filters, category budgets, and net charts. For example, a $25 cash purchase increases monthly spending by $25 and reduces calculated savings by $25. Checking balances, payment coverage and gross card charges remain unchanged. A manual entry records an expense only. It provides no bank evidence, refund, settlement, checking withdrawal or income.

## Storage and identity

The importer owns monthly tabs and source evidence. The app owns **Manual Transactions** and joins this side ledger at read time, using the same boundary as checking expenses. This keeps synthetic IDs out of Gmail reconciliation and separates the manual ledger from the spreadsheet's own Budget Data formulas.

The first audited `transaction.manual.set` creates the tab in the same batch as its first entry. Its fixed 5,001 rows and 11 columns include headers in row 1.

| Columns | Contents |
| --- | --- |
| A | Stable UUID, independent of the row position or merchant |
| B:D | ISO date, literal merchant and positive USD cents |
| E:I | Category, subcategory, memo, tags and account label |
| J:K | Deleted flag and last successful request UUID |

An existing row must have the expected revision. Retries reuse the same request ID. A deletion keeps the original fields and sets the deleted flag. Change History stores the prior and updated values under `manual-<UUID>`. Avoid editing the tab by hand. A missing tab is an empty ledger. Malformed rows, duplicate IDs, unexpected headers or dimensions block reads and saves.

## Duplicate checks

Review > Possible duplicates links to matching purchases. The comparison uses the same amount in cents, a case- and punctuation-insensitive merchant, and dates within three days. Two imported purchases also require matching account labels and card endings. A manual expense can match any account. The list shows the nearest earlier candidate per purchase and excludes deleted, reversed, canceled, failed, declined or held charges.

On a possible match, saving a manual purchase prompts for explicit confirmation. Later imports appear in Review and both entries count until you delete or correct the redundant one. A match can also represent two legitimate purchases. Different final totals, merchant aliases and transactions outside the existing read ranges can escape detection.

## Rollout and recovery

Deploy the app together with these readers. No importer change, new permission, workbook preparation beyond existing editing setup, or manual migration is needed. Verify creation, reload, corrections, duplicate warning, deliberate repeat, deletion and restoration on an isolated test workbook. Check monthly net, gross and checking before and after. Reverting the app hides manual rows and removes their contributions from the older reader. Preserve the tab and audit history for recovery.
