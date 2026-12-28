# Refund evidence

Match a refund from either transaction in the shared dialog. The active ledger must have unique Gmail IDs, the same card and ending, a charge no later than the credit, and enough unrefunded cents. Multiple credits can share a charge. Check refund match in Review covers unresolved or likely evidence. No automatic match is made.

The app uses the existing Refund Links A1:K1000 table. A:H hold the verified relationship and USD amounts. I records owner confirmation or unlinking. J:K hold evidence links. A changed purchase gets a literal verified source URL. Unlinking leaves an Unmatched row. Change History captures prior A:I. No monthly status, purchase category, credit category, spending formula or reimbursement balance is changed. Use the category editor to change the credit attribution separately.

Reload on a conflict. A new import or a scheduled evidence edit can invalidate the snapshot. Review duplicate IDs directly before editing. The writer requires the production headers, including evidence columns. Legacy readers continue to work and rollback leaves confirmed matches in place.

## Receipt conflicts

Check [receipt reservations](receipt-allocations.md#nightly-review-and-recovery) before confirming or moving a credit. A partial reimbursement claim already reserves that credit. A likely or confirmed refund blocks reimbursement use. Unlink the existing relationship before switching. Nightly review and retry must preserve `Owner unlinked` even when matching evidence still exists. Neither task edits the allocation table.
