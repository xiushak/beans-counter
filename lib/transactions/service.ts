import "server-only";

import { readCategoryOptions } from "@/lib/review/owner-categories";
import { checkWorkbookWriteAccess, getWorkbookWriteAccess } from "@/lib/workbook/access";
import { readSheetValues, workbookTabs } from "@/lib/workbook/sheets";
import { getOwnerWorkbookSource, type OwnerWorkbookSource } from "@/lib/reports/owner-source";
import { readReportRanges } from "@/lib/sheets/client";
import {
  editMarkerColumn, editMarkerHeader, filterTransactions, findTransaction, hasAmbiguousSource, isTransactionKey, MONTH_REGISTRY_RANGE,
  parseTransactionFilters, parseTransactions, parseWorkbookLocator, recordIdColumn,
  resolveRegisteredMonth, safeGmailLink, TRANSACTION_RANGE, validateEditSnapshot, type ParsedTransaction,
} from "./data";
import {
  categoryOverrideHeaders, categoryOverrideRange, categoryOverrideTab, hasCategoryEmail, isCategoryTransactionId, readCategoryOverride,
} from "./category-overrides";
import { transactionFixture } from "./fixtures";
import type { TransactionCategoryEditor, TransactionDetail, TransactionList, TransactionSource } from "./types";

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

async function readEditor(
  source: Extract<ReadableWorkbook, { kind: "sheets" }>,
  transaction: ParsedTransaction,
  locator: NonNullable<ReturnType<typeof parseWorkbookLocator>>,
  transactions: readonly ParsedTransaction[],
): Promise<TransactionDetail["editor"]> {
  const column = recordIdColumn(process.env.BUDGET_RECORD_ID_COLUMN);
  if (!column || hasAmbiguousSource(transaction, transactions)) return;

  try {
    if (!(await getWorkbookWriteAccess(source.owner))) return;
    const registry = await readReportRanges([MONTH_REGISTRY_RANGE], source.accessToken);
    if (!registry.ok) return;
    const sheet = resolveRegisteredMonth(registry.ranges[0], locator.sheetId);
    if (!sheet) return;

    const { row } = locator;
    const snapshot = await readReportRanges([
      `'${sheet}'!B5:O5`, `'${sheet}'!B${row}:O${row}`, `'${sheet}'!${column}5`, `'${sheet}'!${column}${row}`,
      `'${sheet}'!${editMarkerColumn}5`, `'${sheet}'!${editMarkerColumn}${row}`,
    ], source.accessToken);
    if (!snapshot.ok) return;

    const [headers, canonical, idHeader, idValue, markerHeader, marker] = snapshot.ranges;
    if (markerHeader[0]?.[0] !== editMarkerHeader) return;
    const edit = validateEditSnapshot(transaction.cells, headers, canonical, idHeader, idValue);
    if (edit) return { sheet, ...edit, edited: marker[0]?.[0] === "Edited" };
  } catch {
    // A readable transaction can still have an unavailable correction snapshot.
  }
}

function findEmailTransaction(transactions: readonly ParsedTransaction[], id: string) {
  const matches = transactions.filter(({ cells }) => cells[11] === id);
  return matches.length === 1 && hasCategoryEmail(id, matches[0].cells[13]) ? matches[0] : undefined;
}

async function readCategoryEditor(
  source: Extract<ReadableWorkbook, { kind: "sheets" }>,
  selected: ParsedTransaction,
  transactions: readonly ParsedTransaction[],
): Promise<TransactionCategoryEditor> {
  const id = selected.cells[11];
  if (!isCategoryTransactionId(id) || findEmailTransaction(transactions, id) !== selected) return { kind: "unidentified" };
  try {
    const grant = await checkWorkbookWriteAccess(source.owner);
    if (grant.kind !== "granted") return { kind: grant.kind === "denied" ? "connect" : "unavailable" };

    const [tabs, options] = await Promise.all([workbookTabs(grant.access), readCategoryOptions(source.accessToken)]);
    const [rows] = tabs.some(({ title }) => title === categoryOverrideTab)
      ? await readSheetValues(grant.access, [categoryOverrideRange]) : [[categoryOverrideHeaders]];
    const override = readCategoryOverride(rows, id);
    if (!options.length || !override) return { kind: "unavailable" };
    const { category, subcategory, revision } = override;
    return { kind: "ready", transactionId: id, options, override: { category, subcategory, revision } };
  } catch {
    return { kind: "unavailable" };
  }
}

export async function getTransactionForOwner(key: string): Promise<
  TransactionFailure | { kind: "missing" } | { kind: "detail"; source: TransactionSource; transaction: TransactionDetail }
> {
  const source = await getOwnerWorkbookSource();
  if (source.kind === "signed-out" || source.kind === "unavailable") return source;
  const emailId = key.startsWith("email-") ? key.slice(6) : "";
  if (!isTransactionKey(key) && !isCategoryTransactionId(emailId)) return { kind: "invalid" };

  try {
    const transactions = await readTransactions(source);
    if (!transactions) return { kind: "unavailable" };
    const selected = emailId ? findEmailTransaction(transactions, emailId) : findTransaction(transactions, key);
    if (!selected) return { kind: "missing" };

    const locator = parseWorkbookLocator(selected.cells[12], process.env.GOOGLE_SHEETS_SPREADSHEET_ID?.trim() ?? "");
    const sources: TransactionDetail["sources"] = [];
    if (locator) sources.push({ label: "Open workbook row", href: locator.href });
    const primary = safeGmailLink(selected.cells[13]);
    if (primary) sources.push({ label: "Open primary email", href: primary });
    const additional = safeGmailLink(selected.cells[14]);
    if (additional && additional !== primary) sources.push({ label: "Open additional email", href: additional });
    const [editor, categoryEditor] = source.kind === "sheets" ? await Promise.all([
      locator ? readEditor(source, selected, locator, transactions) : undefined,
      readCategoryEditor(source, selected, transactions),
    ]) : [];
    return {
      kind: "detail",
      source: source.kind,
      transaction: { ...selected.summary, memo: selected.memo, timeEt: selected.timeEt, sources, editor, categoryEditor },
    };
  } catch {
    return { kind: "unavailable" };
  }
}
