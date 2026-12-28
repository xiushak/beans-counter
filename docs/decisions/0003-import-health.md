# Import health · proposed 2026-12-27

Review renders an owner-only summary. Deploy this reader before [Budget Sync #19](https://github.com/xiushak/beans-counting-sync/pull/19). Missing data is unknown. The importer alone owns Import Health A1:F2. Row 2 holds UTC epoch milliseconds for the last import start, last successful import start and Gmail coverage, then import outcome, Gmail review outcome and enabled flag. An independent read of Sync History E1:G1001 checks the latest nightly update. Over 999 entries requires a range review. A 26-hour threshold accommodates scheduling drift. Counts exclude recorded proposals and claimed receipts using the same queue as Review.

Verify after the first normal import against Last status. A failed publication, mailbox verification failure or timeout may leave the previous result until stale. Roll back the app independently. No ledger or checkpoint changes are needed.
