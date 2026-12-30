# Verification guide

Use fabricated providers, references and amounts. Keep personal data out of fixtures and screenshots. These are checks to run, not a claim of previous results.

From a configured checkout run:

```sh
npm ci
npm run lint
npm run typecheck
npm test
npm run build
```

The [test runner](../scripts/test.mjs) discovers library tests. Browser flows require separate checks. Use fixture mode with an owner session.

- Check signed-out and wrong-owner access, missing grant, file mismatch and a failed range read.
- Check a stale revision, identical replay, changed payload with a reused request ID and an unexpected receipt.
- Open the shared editor from Overview, Transactions and Review. Test focus, draft retention, errors, keyboard navigation and reduced motion in Default and Watercolor on narrow and wide displays.

## Settings regression checks

Use an isolated browser profile. Save a change, reload and check a second tab on the same origin. Switch between Default and Watercolor before saving to verify draft retention.

| Case | Expected result |
| --- | --- |
| Select Transactions after sign-in and open an explicit Overview link | Sign-in lands on Transactions. The explicit link still opens Overview. |
| Set 50 rows per page with 31 eligible payments | The manual batch stops at 30. Coverage includes the entire filtered set. Deleted results use the same page size. |
| Display January 1 at 01:15 Eastern in Los Angeles using a 24-hour clock | The timestamp reads December 31 at 22:15. The transaction stays in January. Date-only rows retain their dates. |
| Set the grouping threshold to 5% with shares of 88%, 5%, 4% and 3% | Other contains 4% and 3%. The 5% slice stays separate. Zero disables grouping. Check all three label modes. |
| Set the monthly alert equal to net spending, then filter to one card | The alert remains visible even when the filtered amount is lower. Clear the threshold to turn it off. |
| Enable privacy mode and reload | Financial content stays concealed until revealed. Navigation and Settings remain accessible. |
| Hide a purchase with two linked allocations | Both contributions disappear. Show hidden rows to recover them. Check that payment coverage and the category budgets still include them. |

## Cross-system cases

| Synthetic input | Expected result |
| --- | --- |
| $100 charge split into $60 and $40 | One normalized purchase and two Ready allocations totaling $100 |
| Same purchase plus eligible $20 pending credit | $100 gross, $80 net under the current production rule |
| Verified posted update to that credit | Net stays $80 |
| $15 received in Venmo and held there | No checking deposit |
| Existing row moves during import | Identity and edit marker stay associated |

Check formula versions and IDs before comparing a test copy with production. For documentation-only changes verify file paths, links, formatting and diff scope. Report checks that could not run and any remaining deployment validation.

## Monthly activity regression checks

| Scenario | Expected result |
| --- | --- |
| $900 rent posts and the same confirmation repeats | One $900 transaction, $900 more net spending, $900 less checking and no change to gross |
| $200 card payoff and a $25 Venmo cash-out | Checking changes by −$175. Neither creates an expense or a second reimbursement |
| Payday estimate replaced by a unique posting already included in B4 | One monthly inflow and no second increase to the balance line |
| Last day of February with next month’s rent scheduled | Monthly totals stop at February 29. The rolling 30-day forecast includes March rent once. |
| A partial or unknown-target reimbursement is deleted | Totals exclude it, source records remain and restoring tracking recovers the workbook balance |
| A Venmo receipt is linked through the app | It leaves web review and becomes unavailable to another charge. Check I:J and Gmail independently |
| Memo fallback on a verified checking event | Save literal text, search for it, reject a stale revision and confirm the original H:L row is unchanged |
| Venmo Spending with a newly created child category | The parent and child persist in G:H only after Save decision |
| Weekly $10 plan with one next date in the selected window | Clothesline shows $10, garden shows $520 per year and conveyor includes that payment once |

## Overview regression checks

Use synthetic data or an isolated workbook. Exercise Default and Watercolor at narrow and desktop widths.

| Case | Expected result |
| --- | --- |
| $1,000 opening, $20 posted rent, $900 rent due | $80 projected low. The smaller debit does not retire the bill |
| December 30 early payroll against January 1 and January 15 | One December posting, January 1 retired and January 15 still visible |
| Old pending alert or conflicting identity | Review warning. Stale pending does not consume scheduled pay. Conflicting evidence suppresses the calculated balance |
| Filter one donut slice, then change month | Transaction details narrow, summary remains unfiltered and historical months omit projections |
| Set a $45 Shopping budget with $50 net spending and filter to Dining | Budget remains $5 over. Editing the current limit preserves the prior month's limit. A scheduled removal takes effect on the selected month |
| March 31 following a 28-day February | Compare the first 28 days of each month. Days 29–31 stay in the full totals. Open a changed merchant to inspect both sets of contributions |
| Monthly subscription rises from $10 to $12 with a separate $3 credit | Annual difference is $24, net cost is $19 and the credit does not count as a price change. Unlink the $12 charge and verify the comparison disappears |
| Hide one of two similar charges in transaction details | Only the selected transaction and its linked contributions disappear. Counts and budgets stay unchanged. Show hidden rows and unhide it |
| Switch to compact density, then switch themes | Transaction rows and the Overview breakdown retain compact spacing and usable controls |
| Negative subtotal or two shares under the selected threshold (default 3%) | Negative subtotal keeps a list. Small shares expand under Other |
| Stale prior snapshot, formula target or future closing date | Save fails. Verify no B4, E4 or audit mutation |
| Valid close of zero | Date and amount save together. Earlier postings do not roll forward twice |
| $300 projected low and $400 buffer | When coverage permits, $0 safe to spend and a $100 shortfall |
| Recent card payment followed by a charge | Estimate only if attributable. An existing scheduled payment prevents a second reserve |

Check the [worked example](decisions/0002-overview-periods.md). Test bank matching on the conveyor independently from the repeating 30-day projection.
