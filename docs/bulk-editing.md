# Bulk editing and merchant rule previews

Open **Transactions → Bulk edit transactions** to pick up to 12 visible transactions on the current page. Filter the page first to narrow the selection. Choose one action per batch.

- **Assign category** creates a one-off override. Use **Load categories** to fetch the catalog and verify current assignments. Rows with splits or ambiguous email IDs stay separate.
- **Replace tags** replaces the full tags field on verified monthly records. Check both the old and new values in the preview. Memo-only editors cannot change tags.
- **Expect full reimbursement** starts tracking a new charge at its original amount. Use the individual editor for an existing balance, receipt links or partial repayments.

Under **Review**, use **Review in bulk** in the card queue for one-off categories or recorded proposals. A proposal leaves the underlying review condition in place. Resolve refund links separately. In Venmo review, choose the treatment first. Only compatible directions with an unused, verified identity appear. Reimbursements need an individual purchase link. The next sync handles Gmail labels.

## Confirming and recovering a batch

Preview shows each change and the reason for any skipped rows. Keep the page open until the saves finish. Each change uses its existing owner-checked workbook operation and audit receipt. Pause waits for the current request. A failure stops the batch. **Retry unconfirmed changes** starts at the first unconfirmed request with the same request ID and payload. For a changed source, stop and refresh, then verify the remaining rows before preparing another batch. Confirmed changes remain applied. Refreshing or leaving the page discards the in-memory retry list.

## Merchant rules

Preview a new or edited rule before confirming. The preview compares exact normalized merchant names across active Budget Data transactions and includes both names for a rename. Existing one-off overrides are marked as retained. Rules can change a split purchase’s base category while its allocations remain intact. When disabling, renaming or deleting a rule, **Workbook fallback** identifies rows that return to workbook categorization. The resulting fallback category is calculated in Sheets after saving. Future purchases and imports after preview may also match.

## Verification

The owner-only GET route `/api/v1/edit-preview` uses bounded reads for categories and selected tag or reimbursement snapshots. It requires workbook editing access and a verified audit header. The preview is advisory. The existing writer validates each request again. No importer deployment or workbook migration is required.

On a synthetic workbook, try a category rule with an override, a split and a similarly named nonmatch. Check a batch containing a missing identity, a hidden row, a partial Venmo receipt and a stale edit. Interrupt a save after the first receipt, retry and verify one audit entry per successful request. Run in both themes at narrow and wide widths.
