# Category splits in the transaction dialog

Use Split by category for a verified purchase or credit. Choose two or more categories and optional subcategories and tags. All amounts must have the source sign and sum to the original amount in cents. Save replaces the existing set. Remove split clears all allocations and restores the effective category, including any one-off override.

The app reads Transaction Review R6:W206 and Budget Data S6 as formulas. It writes literal inputs only to R:V on rows owned by this ID or free rows with a compatible W formula. It rechecks the current category catalog, source identity, amount, deletion state, row snapshot and capacity under the web lease. No new formulas, tabs or deployment dependency. Older versions continue to display Ready allocations.

Budget Data AH:AW keeps one source transaction. S:AE substitutes Ready rows and signs credit contributions by status. Gross counts each purchase once. A $100 charge split $60 and $40 plus a qualifying $20 credit yields $80 net. A $15 repayment toward $30 owed leaves $15 outstanding in the tracker without changing that $80. Split the credit separately if it covers multiple categories. Never reduce the charge split by the refund or reimbursement.

A changed W validation formula, S6 report formula or source identity invalidates an open split draft. On conflict reload before changing the split. Inspect W and S6 on an isolated copy when the editor reports unavailable. Rollback preserves the rows. Use Remove split before rollback if needed.
