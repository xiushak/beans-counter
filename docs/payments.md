# Payment adjustments and final receipts

## Rollout

1. Deploy the companion Beans Counter payment editor first. It stays hidden without the tab and formula. Deploy sync main next. No bank integration, statement upload or separate trigger is required.
2. In a private workbook copy with a separately bound test project, use synthetic data and keep triggers off. Run budgetEnablePayments once in the script editor. It checks the mailbox, bound workbook and existing Budget Data A6 structure. Compare A6:Q, AH6:AW and S6:AE before and after, including a pending credit and a split. Test a manual edit, then a receipt, then Automatic. Check gross, net, detail, review, and original monthly input. Do not run a live Gmail sync against the copy.
3. After verification, pause scheduled writes and app edits, back up Budget Data A6 and the workbook, run budgetEnablePayments once on production and check the unchanged output before resuming. On failure inspect the tab and formula before retrying. The function attempts to restore the original formula on comparison failure. It does not delete the new tab.
4. Normal successful imports scan 14 recent days and one historical week starting at the earliest registered month. RECEIPT_CURSOR advances only after that historical window. Review receiptsMatched and receiptsUnresolved in Last status. They count observations in the scan, including previously matched receipts. Clear the cursor only for a deliberate replay. The first pass through history takes multiple runs.

## Contract

Payment Adjustments A:E is app-owned (Gmail transaction ID, integer cents, Estimated / Settled / Receipt verified / Automatic, revision, original cents). F:I is importer-owned (alert ID, final cents, merchant message ID, original cents). The two independent tables do not align by row. The app journals edits in Change History. Manual amounts win until Automatic restores the receipt or original alert. Original monthly inputs remain source data. Budget Data A6 computes effective amounts and statuses for both gross and net reports. No additional tip is added to a receipt.

Only supported final Lyft, DoorDash, Instacart and Toast templates with authenticated sender, unique amount and card suffix qualify. Require one compatible alert in both directions with merchant, timing and amount bounds. Skip ambiguous, unrecognized and linked cases. An otherwise missing Lyft authorization can enter via the existing card writer only with matching evidence. Merchant receipts remain untouched. An email receipt does not prove bank settlement. Missing emailed tips, mixed payments, item refunds, delayed receipts and unsupported templates can require manual edits. Unresolved counts are diagnostic, not a new transaction queue.

## Recovery

Pause triggers and edits. Preserve both tables and monthly data. Check for an interrupted card write and inspect source identities before retrying. Restore the backed-up A6 formula to disable effective overrides and rename the adjustments tab to disable scanning before reverting code. Restoring the formula does not undo newly inserted monthly alerts. Reconcile those by source ID before resuming. Never delete rows by position.

## Transaction dialog

Use Adjust payment for an eligible Gmail-backed card charge. The three tip buttons use the bill before tip and round once to cents. Repeated clicks replace the preview. Check the total before saving, especially for delivery. Changing the amount defaults to Estimated. Use Settled for an amount you independently verified. Automatic discards the manual preference, even when the most recent receipt arrived after your edit. Review dependent splits, refunds and reimbursements before changing linked amounts. Credits, checking and Venmo use their existing workflows.
