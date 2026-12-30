# 0005 — Checking payments in subscription history

Proposed December 29, 2026 for Beans Counter.

## Data and identity

The app reads Checking Cash Flow H6:L50006 and uses the same posted direct debits and transaction keys as Transactions. A day and amount alone cannot identify a withdrawal. Subscription Links B accepts an existing Gmail ID or the existing bank event ID, a bank- prefix and 43 base64url characters. Distinct items in one bank email keep distinct confirmation references. Conflicting references disable checking history. Ambiguous fallback identities are excluded.

The schedule and links remain app-owned. No importer, formula, column or permission change is required. Never copy checking payments into the monthly card sheets. A linked debit contributes its positive expense amount once to cost history. Cash flow continues to use the signed bank entry.

## Detection and edits

The app groups eligible debits by normalized merchant, skips explicit exclusions and keeps workbook suggestions when both sources name the same service. The last three payments must follow a weekly, fortnightly, monthly, quarterly or yearly pattern. Allow one day of drift for weekly, two for fortnightly and three for calendar periods. Stop suggesting after the next expected date is more than three days overdue. Amounts may change. The user confirms the estimate and next date before any schedule write.

The transaction editor requests an owner-verified draft on demand. A single save writes the schedule, explicit link and audit record. The server rechecks the current transaction choices and revision. Renaming a service retains the selected payment. Future automatic matches use the schedule name and existing merchant rules. User exclusions take precedence.

## Verification and rollback

Run the checking subscription tests and exercise Create subscription in both themes. Confirm a mixed bank alert yields only the direct debit in spending. Check link, unlink, dismissal, restore, stale saves and cost history. For rollback, keep a reader that accepts bank IDs while those links exist. Older readers reject the entire links table when encountering a bank ID. Back up and reconcile affected link rows before reverting that reader. Preserve the bank ledger.
