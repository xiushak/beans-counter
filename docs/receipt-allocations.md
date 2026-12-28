# Sharing receipts across purchases

Open a purchase and enable **Expect reimbursement**. Set **Expected back** to the amount owed. Choose a receipt under **Add a receipt**, then adjust its allocation. Repeat for additional receipts. Save once to apply the entire list. To split a receipt across purchases, open the next charge and choose the remaining balance. **Unlink** removes just that allocation. **Other payments** holds the manual or previously recorded amount. Removing a receipt leaves other payments intact.

For a $120 dinner, allocate $30 from an $80 Venmo payment and $40 from a bank reimbursement. With $5 paid separately, Received is $75 and Net paid is $45. The remaining $50 of the Venmo receipt can cover another purchase. A card credit links back to all purchases where it is used. The reimbursement tracker does not change category splits or signed spending.

## App-owned data

- **Transaction Reimbursements** A:D retain the charge ID, expected cents, total received cents and request revision. For the new format E contains the literal `Reimbursement Allocations`, and F contains the total allocated cents. C minus F is the amount from other payments.
- **Reimbursement Allocations** A2:D5001 has one row per charge and receipt pair. Columns hold Transaction ID, Reimbursement Credit ID, Allocated (cents) and Revision. Revisions match the parent charge. The first linked save creates this tab and any missing tracker columns in the same batch as the audit entry. Subsequent saves reuse owned or empty rows. Removing a link frees its row.
- Four-column manual rows remain readable. A legacy E ID without F reserves the entire receipt. An E ID with F reserves only F cents. Saving that charge migrates its retained links. Duplicate pairs, missing rows, revision mismatches, orphaned allocations and inconsistent totals block edits.
- Before writing, the app checks the original charge, prior links and balances, then recomputes remaining cents across all other purchases. Claims cannot exceed the receipt or the original charge. Deleted purchases retain reservations until restored and unlinked. Replaying a request uses the existing Change History receipt.

## Nightly review and recovery

Daily Spending Sync runs at 10 p.m. Eastern. Spending Sync Retry runs at 7 a.m. Pacific and checks the most recent scheduled primary occurrence using its Eastern date. Before replay, verify the primary result, dated completion marker, Sync State and matching Sync History attempt. Do not overlap writers. The retry uses the current primary procedure.

Both tasks read the following records on full, incremental and recovery passes. Use current headers and grid bounds. The tasks never create or edit app-owned tables.

| Evidence | How to apply it |
| --- | --- |
| Venmo Activity I:J, M:N and Reimbursements M:Q | Verify the treatment, native charge link, unique provider ID, email and existing payments. K is only a suggestion. |
| Transaction Reimbursements A1:F5001 | Honor legacy links and manual overrides, even if the allocation tab does not exist yet. The marker in E requires matching detail. |
| Reimbursement Allocations A1:D5001 | Sum each pair once. Compare per-charge totals with F and per-receipt totals with the receipt amount. Include reservations on deleted purchases. |
| Refund Links and Checking Cash Flow | Preserve owner unlink decisions. Exclude linked refunds, cash-outs, ambiguous references and bank movements that duplicate a Venmo receipt. |

Card credits use the verified Gmail transaction ID. For Venmo, use the exact provider ID in M as UTF-8, including leading zeros. For checking, use the lowercase confirmation or fallback email ID. [eventId](../lib/transactions/checking.ts) prefixes the unpadded base64url SHA-256 digest with `venmo-` or `bank-`. Never infer an ID from the amount, date or row number.

A claim of any size blocks a second Venmo treatment or J assignment. If an $80 receipt covers $30 of one purchase, only $50 remains available in the app. Leave G:J alone. At $80 claimed, no action remains even if the Gmail label persists. Do not link a new native payment to a charge with an app override.

Recheck live IDs, revisions and amounts immediately before each decision and verify the result afterward. If a key cannot be derived, a group is missing or inconsistent, or a claim exceeds a limit, withhold affected writes. Continue independent work and record an incomplete attempt. The web lease, importer lock and scheduled checkpoint protect different writers.

## Rollout and rollback

Deploy this app to all web writers before creating links. No importer change is required. Checking requires a referenced posted Zelle or reimbursement. Cash-outs, ambiguous deposits, payroll and transfers are excluded.

Before reverting to an older reader, record the allocations and unlink them through the current app. Preserve manual amounts and verify the tracker has no allocation markers. Keep the workbook and Change History intact. Restoring an old deployment alone cannot restore data.

Card credits already linked to likely or confirmed refunds are reserved. Unlink the refund before using the credit as a reimbursement. The refund editor also checks existing receipt allocations before confirming. A conflicting bank reference or a reference shared with Venmo is ineligible.
