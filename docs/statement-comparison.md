# Read-only statement check

Transactions → Compare statement uses the active normalized ledger, independent of page filters, allocations and checking balances. Use a single Chase Sapphire Preferred account. Confirm its ending manually because the CSV has no account column. See the [synthetic November sample](../public/samples/sapphire.csv).

Use UTF-8 CSV with Transaction Date, Post Date, Description, Category, Type, Amount, Memo in that order. Dates use MM/DD/YYYY. Purchases are negative USD, returns positive with two decimals. Payment rows are excluded. An optional final Reference column can carry the ledger's primary or secondary Gmail ID when known. Never put actual exports in Git. The client limits input to 1 MB and 2,000 rows, clears the file control and keeps only results until cleared or navigation.

Select an inclusive posting period. Compare by exact transaction day, signed cents and the selected card. An earlier purchase can post in this cycle. Unmatched ledger rows are scoped by transaction day. A repeated amount without distinguishing evidence stays ambiguous. Duplicate warnings require inspection. No write, statement upload, or workbook migration is involved.
