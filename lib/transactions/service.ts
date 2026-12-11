import "server-only";

import { getOwnerSession } from "@/lib/auth/session";
import { commandCapabilities } from "@/lib/commands/server";
import { readReportRanges } from "@/lib/sheets/client";
import {
  filterTransactions, hasAmbiguousSource, isTransactionKey, MONTH_REGISTRY_RANGE, parseTransactionFilters,
  parseTransactions, parseWorkbookLocator, recordIdColumn, resolveRegisteredMonth, safeGmailLink,
  TRANSACTION_RANGE, validateEditSnapshot, type ParsedTransaction,
} from "./data";
import { transactionFixture } from "./fixtures";
import type { TransactionDetail, TransactionList, TransactionSource } from "./types";

type TransactionFailure = { kind: "signed-out" | "invalid" | "unavailable" };

async function readTransactions(): Promise<{ source: TransactionSource; transactions: ParsedTransaction[] }> {
  const source = process.env.BUDGET_DATA_SOURCE ?? (process.env.NODE_ENV === "production" ? "" : "fixture");
  if (source === "fixture") return { source, transactions: parseTransactions(transactionFixture) };
  if (source !== "sheets") throw new Error("Transaction source unavailable");

  const [rows] = await readReportRanges([TRANSACTION_RANGE]);
  return { source, transactions: parseTransactions(rows) };
}

export async function getTransactionsForOwner(params: URLSearchParams): Promise<
  TransactionFailure | { kind: "list"; list: TransactionList; filters: NonNullable<ReturnType<typeof parseTransactionFilters>> }
> {
  if (!(await getOwnerSession())) return { kind: "signed-out" };
  const filters = parseTransactionFilters(params);
  if (!filters) return { kind: "invalid" };

  try {
    const { source, transactions } = await readTransactions();
    return { kind: "list", list: { source, ...filterTransactions(transactions, filters) }, filters };
  } catch {
    return { kind: "unavailable" };
  }
}

async function readEditor(transaction: ParsedTransaction, locator: NonNullable<ReturnType<typeof parseWorkbookLocator>>,
  transactions: readonly ParsedTransaction[]): Promise<TransactionDetail["editor"]> {
  const column = recordIdColumn(process.env.BUDGET_RECORD_ID_COLUMN);
  if (!column || !commandCapabilities().includes("transaction.correct") || hasAmbiguousSource(transaction, transactions)) {
    return undefined;
  }

  try {
    const [registry] = await readReportRanges([MONTH_REGISTRY_RANGE]);
    const sheet = resolveRegisteredMonth(registry, locator.sheetId);
    if (!sheet) return undefined;

    const row = locator.row;
    const [headers, canonical, idHeader, idValue] = await readReportRanges([
      `'${sheet}'!B5:O5`, `'${sheet}'!B${row}:O${row}`, `'${sheet}'!${column}5`, `'${sheet}'!${column}${row}`,
    ]);
    const snapshot = validateEditSnapshot(transaction.cells, headers, canonical, idHeader, idValue);
    return snapshot && { sheet, ...snapshot };
  } catch {
    // The normalized record stays readable when a canonical edit snapshot cannot be established.
    return undefined;
  }
}

export async function getTransactionForOwner(key: string): Promise<
  TransactionFailure | { kind: "missing" } | { kind: "detail"; source: TransactionSource; transaction: TransactionDetail }
> {
  if (!(await getOwnerSession())) return { kind: "signed-out" };
  if (!isTransactionKey(key)) return { kind: "invalid" };

  try {
    const { source, transactions } = await readTransactions();
    const selected = transactions.find((row) => row.summary.key === key);
    if (!selected) return { kind: "missing" };

    const locator = parseWorkbookLocator(selected.cells[12], process.env.GOOGLE_SHEETS_SPREADSHEET_ID?.trim() ?? "");
    const sources: TransactionDetail["sources"] = [];
    if (locator) sources.push({ label: "Open workbook row", href: locator.href });
    const primary = safeGmailLink(selected.cells[13]);
    if (primary) sources.push({ label: "Open primary email", href: primary });
    const additional = safeGmailLink(selected.cells[14]);
    if (additional && additional !== primary) sources.push({ label: "Open additional email", href: additional });
    const editor = source === "sheets" && locator ? await readEditor(selected, locator, transactions) : undefined;

    return { kind: "detail", source, transaction: { ...selected.summary, memo: selected.memo, timeEt: selected.timeEt, sources, editor } };
  } catch {
    return { kind: "unavailable" };
  }
}
