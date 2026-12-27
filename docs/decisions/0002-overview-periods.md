# 0002 — Monthly performance and rolling checking forecasts

Accepted December 26, 2026 · Beans Counter web app · [PR #20](https://github.com/xiushak/beans-counter/pull/20)

## Decision

The selected calendar month answers how much the owner earned and spent. The next 30 days answer whether checking can cover upcoming payments. A month-end cutoff hid next month’s rent and payday. A single total also confused purchases with later card payments.

Keep Monthly Summary unfiltered. Apply card, category and child filters to the trend and detail views. Only the current Pacific month shows projections. Historical months show posted checking activity through the end of that month.

## Worked example

Assume a $1,000 checking close before the month. The only subsequent events are these synthetic transactions.

| Event | Recognized income | Net spending | Checking change |
| --- | ---: | ---: | ---: |
| Payroll | $3,200 | $0 | +$3,200 |
| Card purchase | $0 | $500 | $0 |
| Rent paid directly | $0 | $900 | −$900 |
| Payment against an earlier card statement | $0 | $0 | −$600 |
| Savings transfer | $0 | $0 | −$125 |

Recognized income totals $3,200 and net spending totals $1,400. The owner saved $1,800, or 56.3% of recognized income. Checking rose by $1,575 to $2,575. Filtering to the $500 purchase leaves the summary unchanged. The filtered savings line ends at $2,700.

## Ownership and recovery

[Workbook ownership](0001-workbook-ownership.md) still applies. The importer owns evidence. The owner supplies a verified closing snapshot through B4 and E4. The web app calculates balances and holds the buffer in browser storage. A missing alert can distort all later estimates. Never backfill a projected event as posted.

No new sheet is required. Test [reconciliation and date boundaries](../testing.md) on a private copy. Reverting the UI leaves any saved close intact. If the snapshot was wrong, compare Change History to the statement, check for later edits and reconcile to a verified close. Do not undo unrelated postings.
