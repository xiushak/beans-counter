# 0005 — Checking payments in subscription history

Proposed December 29, 2026 for Beans Counter.

## Data and identity

The app reads Checking Cash Flow H6:L50006 and uses the same posted direct debits and transaction keys as Transactions. A day and amount alone cannot identify a withdrawal. Subscription Links B accepts a verified Gmail ID. Workbooks with **Expense Subscription Links** store bank and manual links there using identical A1:C5001 headers (Service, Transaction ID, Linked). Bank IDs have a bank- prefix and 43 base64url characters. Manual IDs use manual- followed by the entry UUID. Without this optional tab, the updated app also supports these IDs in Subscription Links. Move all non-email links together when adding the separate tab and verify no ID has two owners. Distinct items in one bank email keep distinct confirmation references. Conflicting references disable checking history. Ambiguous fallback identities are excluded.

The schedule and links remain app-owned. No importer, formula, column or permission change is required. Never copy checking payments into the monthly card sheets. A linked debit contributes its positive expense amount once to cost history. Cash flow continues to use the signed bank entry.

## Detection and edits

The app groups eligible debits by normalized merchant, skips explicit exclusions and keeps workbook suggestions when both sources name the same service. The last three payments must follow a weekly, fortnightly, monthly, quarterly or yearly pattern. Allow one day of drift for weekly, two for fortnightly and three for calendar periods. Stop suggesting after the next expected date is more than three days overdue. Amounts may change. The user confirms the estimate and next date before any schedule write.

The transaction editor requests an owner-verified draft on demand. A single save writes the schedule, explicit link and audit record. The server rechecks the current transaction choices and revision. Renaming a service retains the selected payment. An explicit positive link identifies one service. It teaches later payments on the same source, merchant and account, including card ending when present. Unlinking that example removes its influence. Conflicting examples suppress inference. Known merchant rules and literal names handle remaining payments. A per-payment exclusion suppresses that match. A new bill cannot reuse a claimed payment or a known alias. An unrelated name entered without any matching evidence cannot reliably be detected as a duplicate.

Checking forecasts use the same service identity and still require equal signed amounts and a unique posting within three days. Keep the original bank description for display. Soft deletion removes a spending entry and its subscription history while preserving actual cash movements.

## Related expense edits

The app creates **Expense Details** on the first checking category or non-card split save. A1:E5001 contains Expense ID, Category, Subcategory, Split JSON and Revision. Manual categories stay in Manual Transactions. A split uses signed integer cents and must sum to the current expense. A changed source amount falls back to one unsplit contribution until corrected. Transaction Deletions stores checking tombstones. Manual Transactions keeps its own deleted flag. These edits affect app net rows and leave the bank ledger, monthly tabs and report formulas intact.

Refund Links accepts manual and checking transaction IDs. Require matching account labels, dates in order and cumulative credits within the original amount. Free-text accounts cannot stand in for verified cards. Incoming checking refunds require a referenced posted movement explicitly described as a refund. Do not infer a refund from a generic deposit. Reimbursement allocations and matched refunds reserve the same credit against reuse.

## Verification and rollback

Run the checking subscription tests and exercise Create or link subscription in both themes. Confirm a mixed bank alert yields only the direct debit in spending. Check link, unlink, dismissal, restore, stale saves and cost history. For rollback, keep a reader that accepts bank IDs while those links exist. Older readers reject the entire links table when encountering a bank ID. Back up and reconcile affected link rows before reverting that reader. Preserve the bank ledger. Before reverting, check for signed manual refunds, bank tombstones, extended reimbursement IDs and app-only splits. Older versions may reject these tables or omit their contributions. Keep a compatible reader until the data has been reconciled.
