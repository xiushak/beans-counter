import "server-only";

import { readCategoryOptions } from "@/lib/review/owner-categories";
import { checkWorkbookWriteAccess, type WorkbookWriteAccess } from "@/lib/workbook/access";
import { hasWorkbookEditHistory } from "@/lib/workbook/history";
import { readGridRow, readSheetValues, workbookTabs } from "@/lib/workbook/sheets";
import { getOwnerWorkbookSource, type OwnerWorkbookSource } from "@/lib/reports/owner-source";
import { readReportRanges } from "@/lib/sheets/client";
import {
  editMarkerColumn, editMarkerHeader, filterTransactions, findTransaction, hasAmbiguousSource, indexTransactionsById, isTransactionKey, MONTH_REGISTRY_RANGE,
  parseTransactionFilters, parseTransactions, parseWorkbookLocator, recordIdColumn,
  resolveRegisteredMonth, safeGmailLink, TRANSACTION_RANGE, validateEditSnapshot, type ParsedTransaction,
} from "./data";
import {
  categoryFormulaRange, categoryOverrideHeaders, categoryOverrideRange, categoryOverrideTab,
  hasCategoryOverrideFormula, isCategoryTransactionId, readCategoryOverride, wrapCategoryFormula,
} from "./category-overrides";
import { isTransactionDeleted } from "./deletion";
import { getTransactionDeletion, readTransactionDeletions } from "./deletion-workbook";
import { getTransactionReimbursement } from "./reimbursements";
import { transactionFixture } from "./fixtures";
import type { TransactionCategoryEditor, TransactionDetail, TransactionList, TransactionSource } from "./types";

type TransactionFailure = { kind: "signed-out" | "invalid" | "unavailable" };
type ReadableWorkbook = Extract<OwnerWorkbookSource, { kind: "fixture" | "sheets" }>;

async function readLiveTransactions(accessToken: string) {
  const result = await readReportRanges([TRANSACTION_RANGE], accessToken);
  return result.ok ? parseTransactions(result.ranges[0]) : null;
}

async function readTransactions(source: ReadableWorkbook) {
  return source.kind === "fixture" ? parseTransactions(transactionFixture) : readLiveTransactions(source.accessToken);
}

export async function readLiveTransactionIndex(accessToken: string) {
  try {
    return indexTransactionsById(await readLiveTransactions(accessToken) ?? []);
  } catch {
    return indexTransactionsById([]);
  }
}

export async function getTransactionsForOwner(params: URLSearchParams): Promise<
  TransactionFailure | { kind: "list"; list: TransactionList; filters: NonNullable<ReturnType<typeof parseTransactionFilters>> }
> {
  const source = await getOwnerWorkbookSource();
  if (source.kind === "signed-out" || source.kind === "unavailable") return source;
  const filters = parseTransactionFilters(params);
  if (!filters) return { kind: "invalid" };

  try {
    const [transactions, deletions] = await Promise.all([
      readTransactions(source),
      source.kind === "sheets" ? readTransactionDeletions(source.accessToken) : undefined,
    ]);
    if (!transactions) return { kind: "unavailable" };
    const rows = transactions.filter(({ cells }) =>
      Boolean(deletions && isTransactionDeleted(deletions, cells[11])) === Boolean(filters.deleted));
    return { kind: "list", list: { source: source.kind, ...filterTransactions(rows, filters) }, filters };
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

async function readCategoryEditor(
  access: WorkbookWriteAccess,
  transactionId: string,
  tabs: Awaited<ReturnType<typeof workbookTabs>>,
): Promise<TransactionCategoryEditor> {
  try {
    const hasOverrides = tabs.some(({ title }) => title === categoryOverrideTab);
    const [options, [formulaCell], [rows]] = await Promise.all([
      readCategoryOptions(access.token),
      readGridRow(access, categoryFormulaRange),
      hasOverrides ? readSheetValues(access, [categoryOverrideRange]) : [[categoryOverrideHeaders]],
    ]);
    const formula = formulaCell?.userEnteredValue?.formulaValue ?? "";
    const override = readCategoryOverride(rows, transactionId);
    if (!options.length || !override ||
        !(hasOverrides ? hasCategoryOverrideFormula(formula) : wrapCategoryFormula(formula))) {
      return { kind: "unavailable" };
    }
    const { category, subcategory, revision } = override;
    return { kind: "ready", transactionId, options, override: { category, subcategory, revision } };
  } catch {
    return { kind: "unavailable" };
  }
}

async function readEditingAccess(source: Extract<ReadableWorkbook, { kind: "sheets" }>) {
  const grant = await checkWorkbookWriteAccess(source.owner);
  if (grant.kind !== "granted") return { kind: grant.kind } as const;
  try {
    const tabs = await workbookTabs(grant.access);
    if (!await hasWorkbookEditHistory(grant.access, tabs)) return { kind: "denied" } as const;
    return { kind: "ready", access: grant.access, tabs } as const;
  } catch {
    return { kind: "unavailable" } as const;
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
    const [transactions, deletions, write] = await Promise.all([
      readTransactions(source),
      source.kind === "sheets" ? readTransactionDeletions(source.accessToken).catch(() => undefined) : undefined,
      source.kind === "sheets" ? readEditingAccess(source) : undefined,
    ]);
    if (!transactions) return { kind: "unavailable" };
    const byId = indexTransactionsById(transactions);
    const selected = emailId ? byId.get(emailId) : findTransaction(transactions, key);
    if (!selected) return { kind: "missing" };

    const locator = parseWorkbookLocator(selected.cells[12], process.env.GOOGLE_SHEETS_SPREADSHEET_ID?.trim() ?? "");
    const sources: TransactionDetail["sources"] = [];
    if (locator) sources.push({ label: "Open workbook row", href: locator.href });
    const primary = safeGmailLink(selected.cells[13]);
    if (primary) sources.push({ label: "Open primary email", href: primary });
    const additional = safeGmailLink(selected.cells[14]);
    if (additional && additional !== primary) sources.push({ label: "Open additional email", href: additional });
    const id = selected.cells[11];
    const verifiedId = isCategoryTransactionId(id) && byId.get(id) === selected ? id : undefined;
    const readyWrite = deletions && write?.kind === "ready" ? write : undefined;
    const deleted = Boolean(deletions && isTransactionDeleted(deletions, id));
    const canEdit = Boolean(readyWrite && !deleted);
    const [editor, categoryEditor, reimbursement, deletion] = source.kind === "sheets" ? await Promise.all([
      canEdit && locator ? readEditor(source, selected, locator, transactions) : undefined,
      deleted ? undefined : !verifiedId ? { kind: "unidentified" } as const : readyWrite
        ? readCategoryEditor(readyWrite.access, verifiedId, readyWrite.tabs)
        : { kind: write?.kind === "denied" ? "connect" : "unavailable" } as const,
      verifiedId ? getTransactionReimbursement(source.accessToken, verifiedId, canEdit, readyWrite?.tabs, selected.summary)
        .catch(() => undefined) : undefined,
      verifiedId && deletions ? getTransactionDeletion(readyWrite?.access ?? null, verifiedId, deletions)
        .catch(() => undefined) : undefined,
    ]) : [];
    return {
      kind: "detail",
      source: source.kind,
      transaction: { ...selected.summary, memo: selected.memo, sources, editor, categoryEditor, reimbursement, deletion },
    };
  } catch {
    return { kind: "unavailable" };
  }
}
