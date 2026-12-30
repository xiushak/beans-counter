# Spending and review improvements

The integration base is web main 97b9b5c. All amounts below use integer cents inside the app. Work is split by owner and reviewed together in one web PR. No change to Apps Script or scheduled tasks is required.

| Work | Plan | Acceptance case |
| --- | --- | --- |
| Bulk editing | Select visible transactions, check eligibility and preview the changes. Reuse the existing per-item saves. | A stale row cannot silently overwrite a correction. Confirmed saves remain distinguishable from unconfirmed ones. |
| Bulk review | Preview card proposals separately from direct Venmo decisions. | A saved proposal leaves the source review condition intact. Partially allocated receipts cannot be consumed again. |
| Merchant rule preview | Use the same merchant normalization as rules. Compare old and proposed categories and identify protected assignments. | An excluded purchase or unsupported row cannot be advertised as a guaranteed recategorization. |
| Month comparison | Use Pacific reporting days and cap both current periods at the shorter available span. Retain the full comparison. | Test unequal months, leap years and January. |
| What changed | Compare net allocations by category and merchant. Surface purchases behind the changes. | Credits and split purchases retain their signed contribution. |
| Budget history | Version the existing local category limits by effective month. | Editing or removing a limit leaves earlier months unchanged. Legacy values remain usable. |
| Manual spending | Put owner-entered expenses in a separate table with identity, revisions and audited edits. | Edits and deletion update net results without manufacturing bank or Gmail evidence. |
| Transaction timeline | Combine dated financial events and verified app changes. Separate undated receipt evidence. | Do not match by merchant or amount. A missing journal never hides the transaction. |
| Duplicate detection | Flag similar expenses at entry and on subsequent review. Show evidence and links. | Never delete or combine plausible repeat charges automatically. |
| Subscription changes | Compare linked payments and estimate the recurring difference at the selected frequency. | Exclusions and insufficient history stay distinct from a zero change. |
| Subscription history | Show dated linked payments and cumulative recorded cost. | The recorded sum is separate from the annual estimate. |
| Action center | Group open decisions, financial follow-ups, possible duplicates and sync issues in Review. | Unknown counts stay unknown. Recorded proposals are separate from items awaiting decisions. |
| Sync history | Read the latest import snapshot and list scheduled review runs with recorded counts and timing. | Earlier successful runs cannot mask a later failure. Unknown counts and missing clocks are explicit. |

## Integration

Run synthetic tests for each area and the combined lint, typecheck and test suite. Exercise both visual themes on narrow and wide screens. For write testing use a private workbook copy. The review branch does not authorize production writes, deployment or merging.
