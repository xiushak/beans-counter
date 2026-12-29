# Payment adjustments and final receipts

## Rollout

1. Deploy the companion Beans Counter payment editor first. It stays hidden without the tab and formula. Deploy sync main next. No bank integration, statement upload or separate trigger is required.
2. In a private workbook copy with a separately bound test project, use synthetic data and keep triggers off. Run budgetEnablePayments once in the script editor. It checks the mailbox, bound workbook and existing Budget Data A6 structure. Compare A6:Q, AH6:AW and S6:AE before and after, including a pending credit and a split. Test a manual edit, then a receipt, then Automatic. Check gross, net, detail, review, and original monthly input. Do not run a live Gmail sync against the copy.
3. After verification, pause scheduled writes and app edits, back up Budget Data A6 and the workbook, run budgetEnablePayments once on production and check the unchanged output before resuming. On failure inspect the tab and formula before retrying. The function attempts to restore the original formula on comparison failure. It does not delete the new tab.
4. Normal successful imports scan 14 recent days and one historical week starting at the earliest registered month. RECEIPT_CURSOR advances only after that historical window. Review receiptsMatched and receiptsUnresolved in Last status. They count observations in the scan, including previously matched receipts. Clear the cursor only for a deliberate replay. The first pass through history takes multiple runs.

## Contract

Payment Adjustments A:E is app-owned (Gmail transaction ID, integer cents, Estimated / Settled / Receipt verified / Automatic, revision, original cents). F:K is importer-owned (alert ID, final cents, merchant message ID, original cents, optional pre-tax subtotal cents and tip cents). The two independent tables do not align by row. The app journals edits in Change History. Manual amounts win until Automatic restores the receipt or original alert. Original monthly inputs remain source data. Budget Data A6 computes effective amounts and statuses for both gross and net reports. No additional tip is added to a receipt.

Only supported final Lyft, DoorDash, Instacart, Toast, Square, Uber rides and Uber Eats templates with authenticated sender, unique amount and card suffix qualify. Require one compatible alert in both directions with merchant, timing and amount bounds. Skip ambiguous, unrecognized and linked cases. An otherwise missing Lyft authorization can enter via the existing card writer only with matching evidence. Merchant receipts remain untouched. An email receipt does not prove bank settlement. Missing emailed tips, mixed payments, item refunds, delayed receipts and unsupported templates can require manual edits. Unresolved counts are diagnostic, not a new transaction queue.

## Recovery

Pause triggers and edits. Preserve both tables and monthly data. Check for an interrupted card write and inspect source identities before retrying. Restore the backed-up A6 formula to disable effective overrides and rename the adjustments tab to disable scanning before reverting code. Restoring the formula does not undo newly inserted monthly alerts. Reconcile those by source ID before resuming. Never delete rows by position.

## Transaction dialog

Use Adjust payment for an eligible Gmail-backed card charge. The three tip buttons use the bill before tip and round once to cents. Repeated clicks replace the preview. Check the total before saving, especially for delivery. Changing the amount defaults to Estimated. Use Settled for an amount you independently verified. Automatic discards the manual preference, even when the most recent receipt arrived after your edit. Review dependent splits, refunds and reimbursements before changing linked amounts. Credits, checking and Venmo use their existing workflows.

## Coverage and settlement

Transactions shows dollar amounts and counts across the entire filtered set of card charges. Credits, temporary holds, checking debits and Venmo are excluded. Use Select all on page for up to 30 eligible charges, choose Receipt verified only, or select individual rows and review the selection before confirming. One audited batch sets the status to Settled at the existing amounts. Reload if any selection changed. Settled is a manual confirmation, not a bank feed.

Settings → Display preferences lets you show 25, 30, 50 or 100 transactions per page. The default is 30. A manual settlement batch always accepts at most 30 charges. If a shortcut would select more than 30, it is disabled. Select individual charges or reduce the page size. Review the names and amounts in the settlement list because it includes eligible charges hidden from the transaction results.

Enter the bill with tax but without tip. A supported receipt may supply the pre-tax subtotal and existing tip. Percent presets and custom percentages use the subtotal when available and add the tip to the full bill. Custom dollar tips are added directly. Check discounts and included service charges before saving.

The transaction header saves status changes immediately at the displayed amount. Undo settlement keeps that amount and marks it Receipt verified when the linked receipt agrees, otherwise Estimated. Use Restore automatic in the amount editor to follow future imports. Unsaved amount or status changes must be saved or discarded before using the header. Changing pages or filters clears the selection.

## Settle previous months

Payment coverage → Settle previous months uses the full active ledger regardless of pagination or filters. The app calendar (America/Los_Angeles) excludes this month and future months. Choose individual months or select all. The optional tip exclusion uses category, subcategory and merchant heuristics. Check the counts and amounts before confirming. Only eligible, unique Gmail-backed card charges are included.

The app records an assumption by putting an opaque batch reference and evidence digest in the existing Payment Adjustments revision field. It preserves manual values, using Automatic for new rows. No amount, ledger status, receipt, refund, split or reimbursement is edited. The app displays Assumed settled separately in the list and payment coverage. The workbook retains the underlying status. A changed receipt or manual payment supersedes the assumption. The server recomputes the eligible set and rejects a stale preview. Undo batch clears only still-active markers by replacing their revisions, without removing rows or restoring obsolete values. The operation is audited in Change History. No migration or trigger change is needed.
