import { auditEvents } from "./timeline";
import {monthPlan} from "./month-settlement";
import {paymentState} from "./coverage";
import { paymentRead, paymentTab, paymentSnapshot } from "./payment";
import "server-only";

import { cache } from "react";
import { readCategoryOptions } from "../review/owner-categories";
import { manualTransaction, readManual } from "./manual-ledger";
import { duplicatePairs } from "./duplicates";
import { splitRange, splitSnapshot } from "./splits";
import { CASH_RANGES } from "../planning/cash-flow";
import { memoIndex, readMemos } from "./memos";
import { applyDetails, readDetails } from "./expense-edits";
import { checkingTransactions } from "./checking";
import { CATEGORY_ADDITIONS_END, CATEGORY_ADDITIONS_RANGE, CATEGORY_RULE_OPTIONS_RANGE, categoryRuleOptions } from "@/lib/review/merchant-rules";
import { checkWorkbookWriteAccess, type WorkbookWriteAccess } from "@/lib/workbook/access";
import { hasWorkbookEditHistory } from "@/lib/workbook/history";
import { readGridRow, readSheetValues, workbookTabs, type WorkbookTab } from "@/lib/workbook/sheets";
import { getOwnerWorkbookSource, type OwnerWorkbookSource } from "@/lib/reports/owner-source";
import { readReportRanges } from "@/lib/sheets/client";
import {
  editMarkerColumn, editMarkerHeader, filterTransactions, findTransaction, expenseIndex, hasAmbiguousSource, indexTransactionsById, isTransactionKey, MONTH_REGISTRY_RANGE,
  parseTransactionFilters, parseTransactions, parseWorkbookLocator, recordIdColumn,
  resolveRegisteredMonth, safeGmailLink, TRANSACTION_RANGE, validateEditSnapshot, type ParsedTransaction,
} from "./data";
import {
  categoryFormulaRange, categoryOverrideHeaders, categoryOverrideRange, categoryOverrideTab,
  hasCategoryOverrideFormula, isCategoryTransactionId, readCategoryOverride, wrapCategoryFormula,
} from "./category-overrides";
import { filterDeletedTransactions, hasDeletedTransactions, isTransactionDeleted } from "./deletion";
import { getTransactionDeletion, readTransactionDeletions } from "./deletion-workbook";
import { getTransactionReimbursement, readReimbursementTracker } from "./reimbursements";
import { chartToday } from "../charts/ranges";
import { sampleCheckingActivity, transactionFixture } from "./fixtures";
import { claimedCredits, refundEditor, refundRange } from "./refund-edit";
import { indexRefundLinks } from "./refund-links";
import type { TransactionCategoryEditor, TransactionDetail, TransactionList, TransactionSource } from "./types";

type TransactionFailure = { kind: "signed-out" | "invalid" | "unavailable" };
type ReadableWorkbook = Extract<OwnerWorkbookSource, { kind: "fixture" | "sheets" }>;
type SheetsWorkbook = Extract<ReadableWorkbook, { kind: "sheets" }>;

async function readTransactionSnapshot(source: Pick<SheetsWorkbook, "kind" | "accessToken"> | { kind: "fixture" }, includeChecking = false) {
  try {
    const result = source.kind === "sheets" ? await readReportRanges(includeChecking ? [TRANSACTION_RANGE, CASH_RANGES[1]] : [TRANSACTION_RANGE], source.accessToken) : undefined;
    if (result && !result.ok) return null;
    const canonical = result ? result.ranges[0] : transactionFixture;
    const transactions = parseTransactions(canonical);
    if (includeChecking) transactions.push(...checkingTransactions(result ? result.ranges[1] : sampleCheckingActivity(chartToday())));
    return { canonical, transactions, extra: new Map<ParsedTransaction, ReturnType<typeof applyDetails>>() };
  } catch {
    return null;
  }
}

async function readTransactionTabs(source: SheetsWorkbook) {
  const id = process.env.GOOGLE_SHEETS_SPREADSHEET_ID?.trim();
  return id ? workbookTabs({ id, token: source.accessToken }).catch(() => undefined) : undefined;
}

export async function readLiveTransactionIndex(accessToken: string) {
  const snapshot = await readTransactionSnapshot({ kind: "sheets", accessToken });
  return indexTransactionsById(snapshot?.transactions ?? []);
}

export async function readRefundRows(accessToken: string) {
  // Keep this optional range separate so a missing tab cannot break the core reads.
  const result = await readReportRanges(["'Refund Links'!A1:H1000"], accessToken);
  return result.ok ? result.ranges[0] : [];
}

async function withManual(source: SheetsWorkbook, tabs: Promise<WorkbookTab[] | undefined>) {
  const [snapshot, known] = await Promise.all([readTransactionSnapshot(source, true), tabs]);
  if (!snapshot || !known) return null;
  const access = { id: process.env.GOOGLE_SHEETS_SPREADSHEET_ID!.trim(), token: source.accessToken };
  const [ledger, details] = await Promise.all([readManual(access, known), readDetails(access, known)]);
  for (const { entry } of ledger.entries.values()) snapshot.transactions.push(manualTransaction(entry));
  const extra = new Map(snapshot.transactions.filter(tx => tx.bank || tx.manual)
    .map(tx => [tx, applyDetails(tx, details.entries)]));
  return { ...snapshot, extra };
}

export const getDuplicatePairsForOwner = cache(async function getDuplicatePairsForOwner() {
  const source = await getOwnerWorkbookSource();
  if (source.kind === "fixture") return duplicatePairs(parseTransactions(transactionFixture).map(tx => tx.summary));
  if (source.kind !== "sheets") return null;
  try {
    const tabs = readTransactionTabs(source);
    const [snapshot, deletions] = await Promise.all([
      withManual(source, tabs),
      tabs.then(value => value && readTransactionDeletions(source.accessToken, value)),
    ]);
    if (!snapshot || !deletions) return null;
    return duplicatePairs(snapshot.transactions.filter(tx =>
      !tx.manual?.deleted && !isTransactionDeleted(deletions, tx.cells[11])).map(tx => tx.summary));
  } catch {
    return null;
  }
});

export async function getTransactionsForOwner(params: URLSearchParams, pageSize?: number): Promise<
  TransactionFailure | { kind: "list"; list: TransactionList; filters: NonNullable<ReturnType<typeof parseTransactionFilters>> }
> {
  const source = await getOwnerWorkbookSource();
  if (source.kind === "signed-out" || source.kind === "unavailable") return source;
  const filters = parseTransactionFilters(params);
  if (!filters) return { kind: "invalid" };

  try {
    if (source.kind === "fixture") {
      const rows = filters.deleted ? [] : [...parseTransactions(transactionFixture), ...checkingTransactions(sampleCheckingActivity(chartToday()))];
      return { kind: "list", list: { source: source.kind, ...filterTransactions(rows, filters, pageSize) }, filters };
    }

    const tabs = readTransactionTabs(source);
    const [snapshot, deletions, manualCategories] = await Promise.all([
      withManual(source, tabs),
      tabs.then((value) => value && readTransactionDeletions(source.accessToken, value)),
      filters.deleted ? undefined : readCategoryOptions(source.accessToken).catch(() => []),
    ]);
    if (!deletions || !snapshot) return { kind: "unavailable" };
    if (filters.deleted) {
      const canRestore = hasDeletedTransactions(deletions) && (await readEditingAccess(source, tabs)).kind === "ready";
      const list = filterDeletedTransactions(deletions, snapshot.transactions, filters, canRestore, pageSize);
      return { kind: "list", list: { source: source.kind, ...list }, filters };
    }

    const known = await tabs;
    if (known) {
      const { entries } = await readMemos({ id: process.env.GOOGLE_SHEETS_SPREADSHEET_ID!.trim(), token: source.accessToken }, known);
      const index = memoIndex(snapshot.transactions);
      for (const [id, entry] of entries) {
        const transaction = index.get(id);
        if (transaction) transaction.memo = entry.memo;
      }
    }
    const rows = snapshot.transactions.filter(({ cells, manual }) => !manual?.deleted && !isTransactionDeleted(deletions, cells[11]));
    let previous:TransactionList["previous"];
    let candidates:TransactionList["candidates"];
    if(known?.some(t=>t.title===paymentTab)){
      const write=await readEditingAccess(source,tabs).catch(()=>undefined);
      if(write?.kind==="ready"){
        const byId=indexTransactionsById(snapshot.transactions);
        candidates=await readSheetValues(write.access,["'Payment Adjustments'!A1:K5001","'Budget Data'!A6"],"FORMULA")
          .then(([data,formula])=>{
            const plan=monthPlan(rows,data,formula[0]?.[0]);
            previous=plan.preview;
            for(const entry of plan.entries){
              const tx=byId.get(entry.id);
              if(tx && entry.batch)tx.summary.status="Assumed settled";
            }
            const visible=new Set(filterTransactions(rows, filters, pageSize).items.map(x=>x.key));
            return rows.flatMap(tx=>{
            const id=tx.cells[11], state=paymentState(tx.summary);
            if(!visible.has(tx.summary.key)||!state||state==="settled"||state==="assumed"||typeof id!=="string"||byId.get(id)!==tx)return [];
            const result=paymentSnapshot(tx,data,formula[0]?.[0]);
            return result?[{...tx.summary,id,revision:result.editor.revision}]:[];
          });}).catch(()=>undefined);
      }
    }
    return { kind: "list", list: { source: source.kind, ...filterTransactions(rows, filters, pageSize),
      candidates, previous, manualCategories }, filters };
  } catch {
    return { kind: "unavailable" };
  }
}

async function readEditor(
  source: SheetsWorkbook,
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
  tabs: readonly WorkbookTab[],
): Promise<TransactionCategoryEditor> {
  try {
    const hasOverrides = tabs.some(({ title }) => title === categoryOverrideTab);
    const settings = tabs.find(({ title }) => title === "Category Settings")?.gridProperties;
    const hasAdditions = settings && settings.columnCount >= 13 && settings.rowCount >= CATEGORY_ADDITIONS_END;
    const [values, [formulaCell]] = await Promise.all([
      readSheetValues(access, [CATEGORY_RULE_OPTIONS_RANGE, ...(hasOverrides ? [categoryOverrideRange] : []),
        ...(hasAdditions ? [CATEGORY_ADDITIONS_RANGE] : [])]),
      readGridRow(access, categoryFormulaRange),
    ]);
    const options = categoryRuleOptions(values[0], hasAdditions ? values.at(-1) : undefined);
    const formula = formulaCell?.userEnteredValue?.formulaValue ?? "";
    const override = readCategoryOverride(hasOverrides ? values[1] : [categoryOverrideHeaders], transactionId);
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

async function readEditingAccess(source: SheetsWorkbook, knownTabs: Promise<WorkbookTab[] | undefined>) {
  const [grant, tabs] = await Promise.all([checkWorkbookWriteAccess(source.owner), knownTabs]);
  if (grant.kind !== "granted") return { kind: grant.kind } as const;
  if (!tabs) return { kind: "unavailable" } as const;
  try {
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
    const tabs = source.kind === "sheets" ? readTransactionTabs(source) : Promise.resolve(undefined);
    const [snapshot, deletions, write, knownTabs] = await Promise.all([
      source.kind === "sheets" ? withManual(source, tabs) : readTransactionSnapshot(source, true),
      source.kind === "sheets" ? tabs.then((value) => value && readTransactionDeletions(source.accessToken, value))
        .catch(() => undefined) : undefined,
      source.kind === "sheets" ? readEditingAccess(source, tabs) : undefined,
      tabs,
    ]);
    if (!snapshot) return { kind: "unavailable" };
    const { transactions, canonical } = snapshot;
    const byId = expenseIndex(transactions);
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
    const extra = snapshot.extra.get(selected);
    const expenseId = typeof id === "string" && byId.get(id) === selected && (verifiedId || extra) ? id : undefined;
    const readyWrite = deletions && write?.kind === "ready" ? write : undefined;
    const deleted = Boolean(selected.manual?.deleted || (deletions && isTransactionDeleted(deletions, id)));
    const canEdit = Boolean(readyWrite && !deleted);
    const journal = source.kind === "sheets" && knownTabs?.some(t => t.title === "Change History")
      ? readReportRanges(["'Change History'!C1:J5002"], source.accessToken) : undefined;
    const [directEditor, categoryEditor, reimbursement, deletion, refundLinks, refundEdit] = source.kind === "sheets" ? await Promise.all([
      canEdit && locator ? readEditor(source, selected, locator, transactions) : undefined,
      deleted ? undefined : readyWrite && extra && expenseId
        ? readCategoryOptions(source.accessToken).then(options => ({ kind: "ready" as const, transactionId: expenseId, options, ...extra }))
          .catch(() => ({ kind: "unavailable" as const }))
        : !verifiedId ? { kind: "unidentified" } as const : readyWrite
        ? readCategoryEditor(readyWrite.access, verifiedId, readyWrite.tabs)
        : { kind: write?.kind === "denied" ? "connect" : "unavailable" } as const,
      expenseId && knownTabs ? getTransactionReimbursement(source.accessToken, expenseId, canEdit, knownTabs, selected.summary, byId, deletions)
        .catch(() => undefined) : undefined,
      expenseId && !selected.manual && deletions ? getTransactionDeletion(readyWrite?.access ?? null, expenseId, deletions, canonical)
        .catch(() => undefined) : undefined,
      expenseId && !deleted && deletions && knownTabs?.some(tab => tab.title === "Refund Links")
        ? readRefundRows(source.accessToken).then(rows => indexRefundLinks(rows, byId, deletions).get(expenseId))
        : undefined,
      readyWrite && expenseId && !deleted && deletions && knownTabs?.some(t => t.title === "Refund Links")
        ? Promise.all([readSheetValues(readyWrite.access, [refundRange], "FORMULA"),
            readReimbursementTracker(readyWrite.access, knownTabs)])
          .then(([[rows], tracker]) => tracker.occupied ? undefined :
            refundEditor(expenseId, rows, byId, deletions, claimedCredits(tracker.overrides.values()))).catch(() => undefined) : undefined,
    ]) : [];
    const memoId = typeof id === "string" && memoIndex(transactions).get(id) === selected ? id : undefined;
    const saved = source.kind === "sheets" && knownTabs && memoId
      ? (await readMemos({ id: process.env.GOOGLE_SHEETS_SPREADSHEET_ID!.trim(), token: source.accessToken }, knownTabs)).entries.get(memoId)
      : undefined;
    const payment = readyWrite && verifiedId && deletions && !deleted && knownTabs?.some(t=>t.title===paymentTab)
      ? await paymentRead(readyWrite.access,selected).then(value=>value?.editor).catch(()=>undefined) : undefined;
    const split = readyWrite && verifiedId && !deleted && categoryEditor?.kind === "ready"
      ? await readSheetValues(readyWrite.access, [splitRange, "'Budget Data'!S6"], "FORMULA")
        .then(([rows, report]) => splitSnapshot(selected, rows, report[0]?.[0])).catch(() => undefined)
      : undefined;
    if (split && categoryEditor?.kind === "ready") {
      categoryEditor.split = { id: split.id, revision: split.revision, parts: split.parts };
    }
    const history = await journal;
    const manualId = selected.manual ? "manual-" + selected.manual.id : undefined;
    const events = history?.ok ? auditEvents(history.ranges[0], verifiedId ?? memoId ?? manualId,
      directEditor ? directEditor.sheet + "/" + directEditor.recordId : undefined) : undefined;
    const manualCategories = selected.manual && readyWrite && source.kind === "sheets"
      ? await readCategoryOptions(source.accessToken).catch(() => []) : undefined;
    const memo = saved?.memo ?? selected.memo;
    const editor = !saved && directEditor ? directEditor : canEdit && memoId ? {
      memoKey: selected.summary.key, sheet: "Transaction Memos", recordId: memoId, identity: saved?.revision ?? "",
      edited: Boolean(saved), fields: { memo: memo ?? "", tags: selected.summary.tags ?? "", category: "", subcategory: "" },
    } : undefined;
    const memoUnavailable = editor || deleted ? undefined
      : source.kind === "fixture" ? "Sample transactions are read-only."
      : write?.kind === "denied" ? "Connect workbook editing in Settings to save memos."
      : !readyWrite ? "Workbook editing could not be verified. Reload the transaction to try again."
      : !locator ? "This transaction has no valid workbook row link."
      : !recordIdColumn(process.env.BUDGET_RECORD_ID_COLUMN) ? "Transaction record IDs are not configured for in-app memo editing."
      : "The workbook row or its record ID could not be verified. Check for missing transaction IDs in Settings.";
    return {
      kind: "detail",
      source: source.kind,
      transaction: { ...selected.summary, manual: selected.manual, manualCategories, auditEvents: events, payment, memo, memoUnavailable, sources, editor, categoryEditor, reimbursement: reimbursement?.reimbursement,
        reimbursementRelated: deleted ? undefined : reimbursement?.related, deletion, refundLinks, refundEditor: refundEdit },
    };
  } catch {
    return { kind: "unavailable" };
  }
}
