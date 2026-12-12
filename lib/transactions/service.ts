import "server-only";

import { getOwnerWorkbookSource, type OwnerWorkbookSource } from "@/lib/reports/owner-source";
import { readReportRanges } from "@/lib/sheets/client";
import {
  filterTransactions, isTransactionKey, parseTransactionFilters, parseTransactions,
  parseWorkbookLocator, safeGmailLink, TRANSACTION_RANGE,
} from "./data";
import { transactionFixture } from "./fixtures";
import type { TransactionDetail, TransactionList, TransactionSource } from "./types";

type TransactionFailure = { kind: "signed-out" | "invalid" | "unavailable" };
type ReadableWorkbook = Extract<OwnerWorkbookSource, { kind: "fixture" | "sheets" }>;

async function readTransactions(source: ReadableWorkbook) {
  if (source.kind === "fixture") return parseTransactions(transactionFixture);

  const result = await readReportRanges([TRANSACTION_RANGE], source.accessToken);
  return result.ok ? parseTransactions(result.ranges[0]) : null;
}

export async function getTransactionsForOwner(params: URLSearchParams): Promise<
  TransactionFailure | { kind: "list"; list: TransactionList; filters: NonNullable<ReturnType<typeof parseTransactionFilters>> }
> {
  const source = await getOwnerWorkbookSource();
  if (source.kind === "signed-out" || source.kind === "unavailable") return source;
  const filters = parseTransactionFilters(params);
  if (!filters) return { kind: "invalid" };

  try {
    const transactions = await readTransactions(source);
    if (!transactions) return { kind: "unavailable" };
    return { kind: "list", list: { source: source.kind, ...filterTransactions(transactions, filters) }, filters };
  } catch {
    return { kind: "unavailable" };
  }
}

export async function getTransactionForOwner(key: string): Promise<
  TransactionFailure | { kind: "missing" } | { kind: "detail"; source: TransactionSource; transaction: TransactionDetail }
> {
  const source = await getOwnerWorkbookSource();
  if (source.kind === "signed-out" || source.kind === "unavailable") return source;
  if (!isTransactionKey(key)) return { kind: "invalid" };

  try {
    const transactions = await readTransactions(source);
    if (!transactions) return { kind: "unavailable" };
    const selected = transactions.find((row) => row.summary.key === key);
    if (!selected) return { kind: "missing" };

    const locator = parseWorkbookLocator(selected.cells[12], process.env.GOOGLE_SHEETS_SPREADSHEET_ID?.trim() ?? "");
    const sources: TransactionDetail["sources"] = [];
    if (locator) sources.push({ label: "Open workbook row", href: locator.href });
    const primary = safeGmailLink(selected.cells[13]);
    if (primary) sources.push({ label: "Open primary email", href: primary });
    const additional = safeGmailLink(selected.cells[14]);
    if (additional && additional !== primary) sources.push({ label: "Open additional email", href: additional });
    return {
      kind: "detail",
      source: source.kind,
      transaction: { ...selected.summary, memo: selected.memo, timeEt: selected.timeEt, sources },
    };
  } catch {
    return { kind: "unavailable" };
  }
}
