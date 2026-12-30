# Sharing receipts across purchases

Open a card purchase, completed Venmo expense, direct checking expense or manual purchase and enable **Expect reimbursement**. Set **Expected back** to the amount owed. Choose a receipt under **Add a receipt**, then adjust its allocation. Repeat for additional receipts. Save once to apply the entire list. To split a receipt across purchases, open the next charge and choose the remaining balance. **Unlink** removes just that allocation. **Other payments** holds the manual or previously recorded amount. Removing a receipt leaves other payments intact.

For a $120 dinner, allocate $30 from an $80 Venmo payment and $40 from a bank reimbursement. With $5 paid separately, Received is $75 and Net paid is $45. The remaining $50 of the Venmo receipt can cover another purchase. A card credit links back to all purchases where it is used. The reimbursement tracker does not change category splits or signed spending.

## App-owned data

- **Transaction Reimbursements** A:D retain the charge ID, expected cents, total received cents and request revision. For the new format E contains the literal `Reimbursement Allocations`, and F contains the total allocated cents. C minus F is the amount from other payments.
- **Reimbursement Allocations** A2:D5001 has one row per charge and receipt pair. Columns hold Transaction ID, Reimbursement Credit ID, Allocated (cents) and Revision. Revisions match the parent charge. The first linked save creates this tab and any missing tracker columns in the same batch as the audit entry. Subsequent saves reuse owned or empty rows. Removing a link frees its row.
- Four-column manual rows remain readable. A legacy E ID without F reserves the entire receipt. An E ID with F reserves only F cents. Saving that charge migrates its retained links. Duplicate pairs, missing rows, revision mismatches, orphaned allocations and inconsistent totals block edits.
- Before writing, the app checks the original charge, prior links and balances, then recomputes remaining cents across all other purchases. Claims cannot exceed the receipt or the original charge. Deleted purchases retain reservations until restored and unlinked. Replaying a request uses the existing Change History receipt.

## Review and deployment

Deploy this app to all web writers before creating links. No importer change is required. Independent review jobs must inspect both legacy E links and the allocation table before resolving a Venmo payment in I:J. A partially allocated receipt stays in app Review with the balance available. A fully allocated one leaves the queue. Allocating an app receipt preserves Gmail and its Venmo treatment. Deleting tracking detaches verified native Venmo links in the same write and changes those receipts to Other receipt. Ambiguous or already allocated links block deletion. A native Venmo link cannot be claimed again. Checking requires a referenced posted Zelle or reimbursement. Cash-outs, ambiguous deposits, payroll and transfers are excluded.

Before reverting to an older reader, record the allocations and unlink them through the current app. Preserve manual amounts and verify the tracker has no allocation markers. Keep the workbook and Change History intact. Restoring an old deployment alone cannot restore data.

Card credits already linked to likely or confirmed refunds are reserved. Unlink the refund before using the credit as a reimbursement. The refund editor also checks existing receipt allocations before confirming. A conflicting bank reference or a reference shared with Venmo is ineligible.
