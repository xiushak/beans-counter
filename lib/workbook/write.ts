import { planMonths } from "../transactions/month-settlement";
import { planPayment, planSettlement } from "../transactions/payment";
import { readReimbursementTracker } from "../transactions/reimbursements";
import { claimedCredits, planRefund } from "../transactions/refund-edit";
import { planBalance } from "./balance";
import "server-only";
import { planExpenseDetails } from "../transactions/expense-edits";
import { isExtraId } from "../transactions/expense-id";
import { planManual } from "../transactions/manual";
import { planMemo } from "../transactions/memos";
import { planVenmo } from "../review/venmo-write";

import { dismissalTab, linkTab, planSubscription, subscriptionState } from "../planning/subscriptions";
import { createHash, randomUUID } from "node:crypto";
import { attachReviewDecisions, buildReviewQueue, matchesReviewSnapshot, reviewDecisionHeader, reviewDecisionRange } from "@/lib/review/queue";
import {
  CANONICAL_HEADER, editMarkerColumn, editMarkerHeader, MONTH_REGISTRY_RANGE,
  recordIdColumn, recordIdHeader, resolveRegisteredMonth, sourceIdentity, TRANSACTION_HEADER,
} from "@/lib/transactions/data";
import { isMonth } from "@/lib/reports/date-filters";
import { isTransactionDeleted } from "@/lib/transactions/deletion";
import { planTransactionDeletion, readTransactionDeletions, transactionDeletionTabDefinition } from "@/lib/transactions/deletion-workbook";
import { reimbursementTabDefinition } from "@/lib/transactions/reimbursement-data";
import { planSplit } from "../transactions/splits";
import { planReimbursementEdit } from "@/lib/transactions/reimbursements";
import {
  categoryFormulaRange, categoryIdentityRange, categoryOverrideHeaders, categoryOverrideRange, categoryOverrideTab,
  hasCategoryOverrideFormula, hasUniqueCategoryIdentity, readCategoryOverride, transactionIdFromEmail, wrapCategoryFormula,
} from "@/lib/transactions/category-overrides";
import {
  CATEGORY_ADDITIONS_END, CATEGORY_ADDITIONS_RANGE, CATEGORY_ADDITIONS_START, CATEGORY_RULE_OPTIONS_RANGE,
  categoryAdditionHeaders, categoryRuleOptions, merchantRuleKey, MERCHANT_RULES_RANGE, merchantRuleHeaders,
} from "@/lib/review/merchant-rules";
import { auditHeaderRange, auditHeaders } from "./history";
import { isUuid, type EditReceipt, type WorkbookEdit } from "./schema";
import type { WorkbookWriteAccess } from "./access";
import {
  appendRow, effectiveValue, literalText, readColumnSamples, readGridRow, readGridRows, readSheetValues, updateRow, withWorkbookWrite, workbookTabs,
  WorkbookWriteError, type SheetRequest, type WorkbookTab,
} from "./sheets";

const layoutHeaders = ["Revision", "Charts"];
const tabDefinitions = [
  linkTab,
  dismissalTab,
  { title: "Change History", headers: auditHeaders, rowCount: 5002 },
  { title: "Dashboard Config", headers: layoutHeaders, rowCount: 2 },
  { title: "Review Decisions", headers: reviewDecisionHeader, rowCount: 5002 },
  reimbursementTabDefinition,
  transactionDeletionTabDefinition,
];
const editMarkerColumnNumber = 29;
const categoryChoicesColumn = 14;
const categoryChoicesEnd = CATEGORY_ADDITIONS_END + 16;
const categorySettingsHeaders = [...categoryAdditionHeaders, "Category choices"];
const combinedCategoryFormula = `=LET(names,{A6:A21;K${CATEGORY_ADDITIONS_START}:K${CATEGORY_ADDITIONS_END}},SORT(UNIQUE(FILTER(names,names<>""))))`;
const correctionFields = ["category", "subcategory", "tags", "memo"] as const;

type Mutation = { requests: SheetRequest[]; audit: [target: string, before: string, after: string] };

async function verifyHeaders(access: WorkbookWriteAccess, range: string, headers: readonly string[]) {
  const cells = await readGridRow(access, range);
  if (!headers.every((header, index) => literalText(cells[index]) === header)) {
    throw new WorkbookWriteError("The workbook headers don’t match the edit setup.", 422);
  }
}

function tab(tabs: WorkbookTab[], title: string): WorkbookTab {
  const found = tabs.find((item) => item.title === title);
  if (!found) throw new WorkbookWriteError("Prepare the workbook in Settings before saving.", 422);
  return found;
}

export function prepareWorkbook(access: WorkbookWriteAccess) {
  return withWorkbookWrite(access, async () => {
    const tabs = await workbookTabs(access);
    const ids = new Set(tabs.map(({ sheetId }) => sheetId));
    const requests: SheetRequest[] = [];
    let nextId = 1;
    for (const { title, headers, rowCount } of tabDefinitions) {
      const existing = tabs.find((item) => item.title === title);
      if (existing) {
        if (existing.gridProperties.columnCount < headers.length) {
          throw new WorkbookWriteError("An existing workbook tab doesn’t match the edit setup.", 422);
        }
        await verifyHeaders(access, "'" + title + "'!A1:" + String.fromCharCode(64 + headers.length) + "1", headers);
        const length = rowCount - existing.gridProperties.rowCount;
        if (length > 0) requests.push({ appendDimension: { sheetId: existing.sheetId, dimension: "ROWS", length } });
      } else {
        while (ids.has(nextId)) nextId++;
        const sheetId = nextId++;
        requests.push(
          { addSheet: { properties: { sheetId, title, gridProperties: { rowCount, columnCount: headers.length } } } },
          updateRow(sheetId, 1, 1, headers),
        );
      }
    }
    return { requests, value: undefined };
  });
}

export function assignMissingRecordIds(access: WorkbookWriteAccess) {
  return withWorkbookWrite(access, async () => {
    if (recordIdColumn(process.env.BUDGET_RECORD_ID_COLUMN) !== "AB") {
      throw new WorkbookWriteError("Record ID setup requires column AB.", 422);
    }
    const [tabs, [registry]] = await Promise.all([
      workbookTabs(access), readSheetValues(access, [MONTH_REGISTRY_RANGE]),
    ]);
    const months = tabs.filter((month) => resolveRegisteredMonth(registry, month.sheetId) === month.title);
    if (!months.length) throw new WorkbookWriteError("Register a monthly transaction tab before assigning IDs.", 422);

    const idMonths = months.filter((month) => month.gridProperties.columnCount >= 28);
    const markerMonths = months.filter((month) => month.gridProperties.columnCount >= editMarkerColumnNumber);
    const [sourceRows, idRows, markerRows] = await Promise.all([
      readSheetValues(access, months.map(({ title }) => `'${title}'!B5:H`)),
      idMonths.length ? readSheetValues(access, idMonths.map(({ title }) => `'${title}'!AB5:AB`), "FORMULA") : [],
      markerMonths.length ? readSheetValues(access, markerMonths.map(({ title }) => `'${title}'!AC5:AC`), "FORMULA") : [],
    ]);
    const idsBySheet = new Map(idMonths.map(({ sheetId }, index) => [sheetId, idRows[index]]));
    const markersBySheet = new Map(markerMonths.map(({ sheetId }, index) => [sheetId, markerRows[index]]));
    const requests: SheetRequest[] = [];
    const seen = new Set<string>();
    let assigned = 0;
    for (const [index, month] of months.entries()) {
      const { sheetId, gridProperties } = month;
      const [headers, ...rows] = sourceRows[index];
      if (!CANONICAL_HEADER.slice(0, 7).every((header, column) => headers?.[column] === header)) {
        throw new WorkbookWriteError("A registered month has unexpected transaction headers.", 422);
      }
      const [[idHeader] = [], ...ids] = idsBySheet.get(sheetId) ?? [];
      const [[markerHeader] = [], ...markers] = markersBySheet.get(sheetId) ?? [];
      if ((idHeader !== recordIdHeader && (idHeader || ids.some(([id]) => id))) ||
          (markerHeader !== editMarkerHeader && (markerHeader || markers.some(([marker]) => marker)))) {
        throw new WorkbookWriteError("A registered month already uses the reserved edit columns.", 422);
      }
      for (const [id] of ids) {
        if (id === undefined || id === "") continue;
        if (!isUuid(id) || seen.has(id)) {
          throw new WorkbookWriteError("A record ID is invalid or duplicated. Check column AB in the workbook.", 422);
        }
        seen.add(id);
      }
      const length = editMarkerColumnNumber - gridProperties.columnCount;
      if (length > 0) requests.push({ appendDimension: { sheetId, dimension: "COLUMNS", length } });
      if (idHeader !== recordIdHeader) requests.push(updateRow(sheetId, 5, 28, [recordIdHeader]));
      if (markerHeader !== editMarkerHeader) requests.push(updateRow(sheetId, 5, editMarkerColumnNumber, [editMarkerHeader]));
      for (const [rowIndex, [date, , , , merchant, type, amount]] of rows.entries()) {
        if (ids[rowIndex]?.[0] || typeof date !== "number" || !Number.isInteger(date) || date < 1 ||
            typeof merchant !== "string" || !merchant.trim() || typeof type !== "string" || !type.trim() ||
            typeof amount !== "number" || !Number.isFinite(amount)) continue;
        requests.push(updateRow(sheetId, rowIndex + 6, 28, [randomUUID()]));
        assigned++;
      }
    }
    return { requests, value: assigned };
  });
}

async function requireActiveTransaction(access: WorkbookWriteAccess, tabs: WorkbookTab[], transactionId?: string) {
  if (transactionId && isTransactionDeleted(await readTransactionDeletions(access.token, tabs), transactionId)) {
    throw new WorkbookWriteError("Restore this transaction before making changes.", 409);
  }
}

async function correctTransaction(access: WorkbookWriteAccess, tabs: WorkbookTab[],
  payload: Extract<WorkbookEdit, { type: "transaction.correct" }>["payload"]): Promise<Mutation> {
  const month = tab(tabs, payload.sheet);
  const column = recordIdColumn(process.env.BUDGET_RECORD_ID_COLUMN);
  if (!column || column === editMarkerColumn) throw new WorkbookWriteError("Transaction record IDs haven’t been configured.", 422);
  const [registry, ids] = await readSheetValues(access, [
    MONTH_REGISTRY_RANGE, "'" + month.title + "'!" + column + "5:" + column,
  ]);
  if (resolveRegisteredMonth(registry, month.sheetId) !== month.title || ids[0]?.[0] !== recordIdHeader) {
    throw new WorkbookWriteError("This month isn’t configured for direct corrections.", 422);
  }
  const matches = ids.flatMap(([value], index) => value === payload.recordId ? [index + 5] : []);
  if (matches.length !== 1 || matches[0] < 6) {
    throw new WorkbookWriteError("The transaction could not be located uniquely.", 409);
  }
  const row = matches[0];
  const prefix = "'" + month.title + "'!";
  await Promise.all([
    verifyHeaders(access, prefix + "B5:O5", CANONICAL_HEADER),
    verifyHeaders(access, prefix + editMarkerColumn + "5", [editMarkerHeader]),
  ]);
  const lastColumn = column.length > editMarkerColumn.length || column > editMarkerColumn ? column : editMarkerColumn;
  const cells = await readGridRow(access, prefix + "B" + row + ":" + lastColumn + row);
  const idIndex = [...column].reduce((index, letter) => index * 26 + letter.charCodeAt(0) - 64, 0) - 2;
  const marker = literalText(cells[editMarkerColumnNumber - 2]);
  if (literalText(cells[idIndex]) !== payload.recordId ||
      sourceIdentity(cells.slice(0, CANONICAL_HEADER.length).map(effectiveValue)) !== payload.identity ||
      typeof cells[0]?.userEnteredValue?.numberValue !== "number") {
    throw new WorkbookWriteError("The transaction moved or changed. Reopen it before saving.", 409);
  }
  await requireActiveTransaction(access, tabs, transactionIdFromEmail(effectiveValue(cells[8])));
  if (marker !== "" && marker !== "Edited") throw new WorkbookWriteError("The transaction edit marker is unexpected.", 422);

  const requests: SheetRequest[] = [];
  for (const [index, field] of correctionFields.entries()) {
    const value = payload.changes[field];
    if (value === undefined) continue;
    const current = literalText(cells[10 + index]);
    if (current === undefined || current !== payload.expected[field]) {
      throw new WorkbookWriteError("The transaction changed. Reopen it before saving.", 409);
    }
    if (current !== value) requests.push(updateRow(month.sheetId, row, 12 + index, [value]));
  }
  if (requests.length && marker !== "Edited") requests.push(updateRow(month.sheetId, row, editMarkerColumnNumber, ["Edited"]));
  return { requests, audit: [month.title + "/" + payload.recordId, JSON.stringify(payload.expected), JSON.stringify(payload.changes)] };
}

function categoryDropdown(sheetId: number, startRowIndex: number, endRowIndex: number): SheetRequest {
  return { setDataValidation: {
    range: { sheetId, startRowIndex, endRowIndex, startColumnIndex: 11, endColumnIndex: 12 },
    rule: {
      condition: { type: "ONE_OF_RANGE", values: [{ userEnteredValue: `='Category Settings'!$N$6:$N$${categoryChoicesEnd}` }] },
      strict: true, showCustomUi: true,
    },
  } };
}

async function monthlyCategoryDropdowns(access: WorkbookWriteAccess, tabs: WorkbookTab[], categoryNames: string[]) {
  const [registry] = await readSheetValues(access, [MONTH_REGISTRY_RANGE]);
  const months = tabs.filter((month) => isMonth(month.title) && resolveRegisteredMonth(registry, month.sheetId) === month.title);
  if (!months.length) return [];
  const samples = await readColumnSamples(access, months.flatMap(({ title, gridProperties }) => [
    `'${title}'!L5:L6`, `'${title}'!L${gridProperties.rowCount}`,
  ]));
  return months.map(({ sheetId, gridProperties: { rowCount } }) => {
    const cells = samples.get(sheetId);
    if (literalText(cells?.get(5)) !== "Spending Category" || ![6, rowCount].every((row) => {
      const rule = cells?.get(row)?.dataValidation;
      const options = rule?.condition?.values;
      return rule?.strict === true && rule.showCustomUi === true && rule.condition?.type === "ONE_OF_LIST" &&
        options?.length === categoryNames.length && categoryNames.every((name) => options.some((option) => option.userEnteredValue === name));
    })) {
      throw new WorkbookWriteError("A monthly tab’s category dropdowns changed. Check them in Sheets before adding categories.", 422);
    }
    return categoryDropdown(sheetId, 5, rowCount);
  });
}

async function addCategory(access: WorkbookWriteAccess, tabs: WorkbookTab[],
  { name, parent }: Extract<WorkbookEdit, { type: "category.add" }>["payload"]): Promise<Mutation> {
  const settings = tab(tabs, "Category Settings");
  const { sheetId, gridProperties: { columnCount, rowCount } } = settings;
  const initializing = columnCount === 10;
  if (!initializing && (columnCount < categoryChoicesColumn || rowCount < categoryChoicesEnd)) {
    throw new WorkbookWriteError("The additional category columns could not be verified.", 422);
  }

  const [base, additions = []] = await readSheetValues(access, [
    CATEGORY_RULE_OPTIONS_RANGE, ...(initializing ? [] : [CATEGORY_ADDITIONS_RANGE]),
  ]);
  if (!initializing) {
    await verifyHeaders(access, "'Category Settings'!K5:N5", categorySettingsHeaders);
    const [choices] = await readGridRow(access, "'Category Settings'!N6");
    if (choices?.userEnteredValue?.formulaValue !== combinedCategoryFormula) {
      throw new WorkbookWriteError("The workbook’s category dropdown formula changed.", 422);
    }
  }

  const categories = categoryRuleOptions(base, additions);
  if (!categories.length) throw new WorkbookWriteError("The workbook’s category settings could not be read.", 422);
  const parentCategory = categories.find(({ category }) => category === parent);
  if (parent && !parentCategory) throw new WorkbookWriteError("Choose an existing parent category.", 422);
  const names = parentCategory ? parentCategory.subcategories : categories.map(({ category }) => category);
  if (names.some((existing) => merchantRuleKey(existing) === merchantRuleKey(name))) {
    throw new WorkbookWriteError("That name is already in use here.", 409);
  }

  const rows = additions.slice(1);
  const offset = Array.from({ length: CATEGORY_ADDITIONS_END - CATEGORY_ADDITIONS_START + 1 }, (_, index) => index)
    .find((index) => {
      const [category, subcategoryParent, subcategory] = rows[index] ?? [];
      const cells = parent ? [subcategoryParent, subcategory] : [category];
      return cells.every((cell) => cell == null || cell === "");
    });
  if (offset === undefined) throw new WorkbookWriteError("The workbook’s additional category list is full.", 422);
  const row = CATEGORY_ADDITIONS_START + offset;

  const requests: SheetRequest[] = [];
  if (initializing) {
    const review = tab(tabs, "Transaction Review");
    await verifyHeaders(access, "'Transaction Review'!K6:N6", merchantRuleHeaders);
    const validation = await readGridRows(access, "'Transaction Review'!L7:L206", "dataValidation");
    if (validation.length !== 200 || !validation.every(([cell]) => {
      const rule = cell?.dataValidation;
      return rule?.strict === true && rule.showCustomUi === true && rule.condition?.type === "ONE_OF_RANGE" &&
        rule.condition.values?.length === 1 && rule.condition.values[0].userEnteredValue === "='Category Settings'!$A$6:$A$21";
    })) {
      throw new WorkbookWriteError("The merchant-rule category dropdowns changed. Check Transaction Review in Sheets.", 422);
    }
    requests.push({ appendDimension: { sheetId, dimension: "COLUMNS", length: categoryChoicesColumn - columnCount } });
    if (rowCount < categoryChoicesEnd) {
      requests.push({ appendDimension: { sheetId, dimension: "ROWS", length: categoryChoicesEnd - rowCount } });
    }
    requests.push(
      updateRow(sheetId, 5, 11, categorySettingsHeaders),
      { updateCells: {
        start: { sheetId, rowIndex: CATEGORY_ADDITIONS_START - 1, columnIndex: categoryChoicesColumn - 1 },
        rows: [{ values: [{ userEnteredValue: { formulaValue: combinedCategoryFormula } }] }],
        fields: "userEnteredValue",
      } },
      categoryDropdown(review.sheetId, 6, 206),
      ...await monthlyCategoryDropdowns(access, tabs, categories.map(({ category }) => category)),
    );
  } else {
    const range = parent ? `L${row}:M${row}` : `K${row}`;
    const [first, second] = await readGridRow(access, "'Category Settings'!" + range);
    if (literalText(first) !== "" || (parent && literalText(second) !== "")) {
      throw new WorkbookWriteError("The category list changed. Refresh and try again.", 409);
    }
  }
  requests.push(updateRow(sheetId, row, parent ? 12 : 11, parent ? [parent, name] : [name]));
  return { requests, audit: [parent ? `${parent} / ${name}` : name, "", JSON.stringify({ name, parent })] };
}

function categoryRanges(tabs: WorkbookTab[]) {
  const { columnCount, rowCount } = tab(tabs, "Category Settings").gridProperties;
  const hasAdditions = columnCount >= categoryChoicesColumn && rowCount >= categoryChoicesEnd;
  return [CATEGORY_RULE_OPTIONS_RANGE, ...(hasAdditions ? [CATEGORY_ADDITIONS_RANGE] : [])];
}

async function setTransactionCategory(
  access: WorkbookWriteAccess,
  tabs: WorkbookTab[],
  { requestId, payload }: Extract<WorkbookEdit, { type: "transaction.category.set" }>,
): Promise<Mutation> {
  const { transactionId, category, subcategory, expectedRevision } = payload;
  await requireActiveTransaction(access, tabs, transactionId);
  const budget = tab(tabs, "Budget Data");
  const overrides = tabs.find(({ title }) => title === categoryOverrideTab);
  const [[identities], [formulaCell], [settings, additions], [overrideRows]] = await Promise.all([
    readSheetValues(access, [categoryIdentityRange]),
    readGridRow(access, categoryFormulaRange),
    readSheetValues(access, category ? categoryRanges(tabs) : []),
    readSheetValues(access, overrides ? [categoryOverrideRange] : []),
  ]);
  if (!hasUniqueCategoryIdentity(identities, transactionId)) {
    throw new WorkbookWriteError("This transaction’s email reference is missing or ambiguous.", 409);
  }
  if (category) {
    const option = categoryRuleOptions(settings, additions).find(({ category: name }) => name === category);
    if (!option || (subcategory && !option.subcategories.includes(subcategory))) {
      throw new WorkbookWriteError("Choose a category and subcategory from Category Settings.", 422);
    }
  }

  const current = readCategoryOverride(overrideRows ?? [categoryOverrideHeaders], transactionId);
  if (!current || current.revision !== expectedRevision) {
    throw new WorkbookWriteError("The saved category changed. Reopen this transaction before saving.", 409);
  }
  const formula = formulaCell?.userEnteredValue?.formulaValue ?? "";
  const requests: SheetRequest[] = [];
  let sheetId = overrides?.sheetId;
  if (sheetId === undefined) {
    const wrapper = wrapCategoryFormula(formula);
    if (!wrapper) {
      throw new WorkbookWriteError("The workbook’s transaction report formula could not be verified.", 422);
    }
    await verifyHeaders(access, "'Budget Data'!AH5:AW5", TRANSACTION_HEADER);
    const usedIds = new Set(tabs.map((sheet) => sheet.sheetId));
    sheetId = 1;
    while (usedIds.has(sheetId)) sheetId++;
    requests.push(
      { addSheet: { properties: { sheetId, title: categoryOverrideTab,
        gridProperties: { rowCount: 5001, columnCount: categoryOverrideHeaders.length, frozenRowCount: 1 } } } },
      updateRow(sheetId, 1, 1, categoryOverrideHeaders),
      { updateCells: {
        start: { sheetId: budget.sheetId, rowIndex: 5, columnIndex: 33 },
        rows: [{ values: [{ userEnteredValue: { formulaValue: wrapper } }] }],
        fields: "userEnteredValue",
      } },
    );
  } else if (!hasCategoryOverrideFormula(formula)) {
    throw new WorkbookWriteError("The workbook’s one-off category formula changed. Check Budget Data in Sheets.", 422);
  }
  const row = current.number || (overrideRows?.length ?? 1) + 1;
  if (row > 5001) throw new WorkbookWriteError("The one-off category table is full.", 422);
  const before = current.category ? { category: current.category, subcategory: current.subcategory } : null;
  const after = category ? { category, subcategory } : null;
  return {
    requests: [...requests, updateRow(sheetId, row, 1, [transactionId, category, subcategory, requestId])],
    audit: [transactionId, JSON.stringify(before), JSON.stringify(after)],
  };
}

async function changeMerchantRule(access: WorkbookWriteAccess, tabs: WorkbookTab[],
  edit: Extract<WorkbookEdit, { type: `merchant.rule.${string}` }>): Promise<Mutation> {
  const review = tab(tabs, "Transaction Review");
  const [[header, ...rules], settings, additions] = await readSheetValues(access, [
    MERCHANT_RULES_RANGE, ...categoryRanges(tabs),
  ]);
  if (!merchantRuleHeaders.every((name, index) => header?.[index] === name)) {
    throw new WorkbookWriteError("The workbook merchant rule headers changed.", 422);
  }
  const expected = edit.type === "merchant.rule.add" ? undefined : edit.payload.expected;
  if (edit.type !== "merchant.rule.add") {
    const { row, merchant, category, subcategory, enabled } = edit.payload.expected;
    const cells = await readGridRow(access, `'Transaction Review'!K${row}:N${row}`);
    const apply = literalText(cells[3]) === "" ? false : cells[3]?.userEnteredValue?.boolValue;
    if (literalText(cells[0]) !== merchant || literalText(cells[1]) !== category ||
        literalText(cells[2]) !== subcategory || apply !== enabled) {
      throw new WorkbookWriteError("The merchant rule changed. Refresh and try again.", 409);
    }
    if (edit.type === "merchant.rule.delete") {
      return {
        requests: [updateRow(review.sheetId, row, 11, ["", "", "", false])],
        audit: [merchant, JSON.stringify(expected), ""],
      };
    }
  }
  const payload = edit.type === "merchant.rule.update" ? edit.payload.replacement :
    { ...edit.payload, enabled: true };
  const option = categoryRuleOptions(settings, additions).find(({ category }) => category === payload.category);
  if (!option || (payload.subcategory && !option.subcategories.includes(payload.subcategory))) {
    throw new WorkbookWriteError("Choose a category and subcategory from Category Settings.", 422);
  }
  const key = merchantRuleKey(payload.merchant);
  if (rules.some(([merchant], index) => index + 7 !== expected?.row && typeof merchant === "string" && merchantRuleKey(merchant) === key)) {
    throw new WorkbookWriteError("A rule already exists for this merchant. Check Existing rules.", 409);
  }
  if (expected) {
    return {
      requests: [updateRow(review.sheetId, expected.row, 11, [payload.merchant, payload.category, payload.subcategory, payload.enabled])],
      audit: [expected.merchant, JSON.stringify(expected), JSON.stringify(payload)],
    };
  }
  const empty = Array.from({ length: 200 }, (_, index) => index).find((index) => {
    const [merchant, category, subcategory, enabled] = rules[index] ?? [];
    return [merchant, category, subcategory].every((value) => value == null || value === "") &&
      (enabled == null || enabled === "" || enabled === false);
  });
  if (empty === undefined) throw new WorkbookWriteError("Transaction Review has no empty merchant rule rows.", 422);
  const row = empty + 7;
  const cells = await readGridRow(access, `'Transaction Review'!K${row}:N${row}`);
  if (![0, 1, 2].every((column) => literalText(cells[column]) === "") ||
      (literalText(cells[3]) !== "" && cells[3]?.userEnteredValue?.boolValue !== false)) {
    throw new WorkbookWriteError("The merchant rule row changed. Refresh and try again.", 409);
  }
  return {
    requests: [updateRow(review.sheetId, row, 11, [payload.merchant, payload.category, payload.subcategory, true])],
    audit: [payload.merchant, "", JSON.stringify(payload)],
  };
}

async function planEdit(access: WorkbookWriteAccess, tabs: WorkbookTab[], edit: WorkbookEdit, now: string): Promise<Mutation> {
  if (edit.type === "transaction.refund.set") {
    const tracker = await readReimbursementTracker(access, tabs);
    if (edit.payload.purchase) {
      if (tracker.occupied || claimedCredits(tracker.overrides.values()).has(edit.payload.refund)) {
        throw new WorkbookWriteError("Check reimbursement links and unlink this credit before confirming a refund.", 409);
      }
    }
    return planRefund(access, tabs, edit.payload, claimedCredits(tracker.overrides.values()));
  }
  if (edit.type === "checking.reconcile") {
    const sheet = tab(tabs, "Checking Cash Flow");
    return planBalance(sheet.sheetId, await readGridRows(access, "'Checking Cash Flow'!A3:E4"), edit.payload);
  }
  if (edit.type === "venmo.resolve") return planVenmo(access, tabs, edit.payload, tab(tabs, "Venmo Activity").sheetId, categoryRanges(tabs));
  const { requestId } = edit;
  if (edit.type === "transaction.manual.set") return planManual(access, tabs, edit, categoryRanges(tabs));
  if (edit.type === "transaction.memo.set") {
    await requireActiveTransaction(access, tabs, edit.payload.id);
    return planMemo(access, tabs, edit);
  }
  if (edit.type === "transaction.correct") return correctTransaction(access, tabs, edit.payload);
  if ((edit.type === "transaction.category.set" && isExtraId(edit.payload.transactionId)) ||
      (edit.type === "transaction.split.set" && isExtraId(edit.payload.id))) {
    return planExpenseDetails(access, tabs, edit, categoryRanges(tabs), await readTransactionDeletions(access.token, tabs));
  }
  if (edit.type === "transaction.category.set") return setTransactionCategory(access, tabs, edit);
  if (edit.type === "transaction.reimbursement.set") return planReimbursementEdit(access, tabs, edit);
  if (edit.type === "transaction.deletion.set") return planTransactionDeletion(access, tabs, edit);
  if (edit.type === "category.add") return addCategory(access, tabs, edit.payload);
  if (edit.type === "merchant.rule.add" || edit.type === "merchant.rule.update" || edit.type === "merchant.rule.delete") {
    return changeMerchantRule(access, tabs, edit);
  }
  if (edit.type === "transaction.months") return planMonths(access,tabs,edit.payload,edit.requestId);
  if (edit.type === "transaction.settle") return planSettlement(access,tabs,edit.payload.items,edit.requestId);
  if (edit.type === "transaction.payment.set") return planPayment(access,tabs,edit.payload,edit.requestId);
  if (edit.type === "transaction.split.set") return planSplit(access, tabs, edit.payload, categoryRanges(tabs));
  if (edit.type === "subscription.change") {
    const schedule = tab(tabs, "Bills & Subscriptions");
    const links = tab(tabs, linkTab.title);
    return planSubscription(await subscriptionState(access, tabs), edit.payload, schedule.sheetId, links.sheetId);
  }
  if (edit.type === "dashboard.save") {
    const layout = tab(tabs, "Dashboard Config");
    await verifyHeaders(access, "'Dashboard Config'!A1:B1", layoutHeaders);
    const [revisionCell, chartsCell] = await readGridRow(access, "'Dashboard Config'!A2:B2");
    const revision = literalText(revisionCell);
    const charts = literalText(chartsCell);
    if (revision !== edit.payload.expectedRevision || charts === undefined || (revision === "" && charts !== "")) {
      throw new WorkbookWriteError("The saved chart layout changed. Reload it before saving.", 409);
    }
    return {
      requests: [updateRow(layout.sheetId, 2, 1, [requestId, JSON.stringify(edit.payload.charts)])],
      audit: ["Dashboard Config", revision, requestId],
    };
  }

  const journal = tab(tabs, "Review Decisions");
  await verifyHeaders(access, "'Review Decisions'!A1:G1", reviewDecisionHeader);
  const [decisions, rows] = await readSheetValues(access, [reviewDecisionRange, "'Transaction Review'!A6:H4500"]);
  const queue = attachReviewDecisions(buildReviewQueue(rows, [], "sheets"), decisions, access.actor);
  if (decisions.length >= 5001 || queue.decisionHistory !== "available") {
    throw new WorkbookWriteError("The review journal needs maintenance before adding another decision.", 422);
  }
  const { transactionId, expected, expectedLatestOperationId, decision, note } = edit.payload;
  await requireActiveTransaction(access, tabs, transactionId);
  const item = queue.items.find((item) => item.canPropose && item.transactionId === transactionId);
  if (!item || !matchesReviewSnapshot(item, expected)) {
    throw new WorkbookWriteError("The review item changed. Refresh the queue before saving.", 409);
  }
  if (expectedLatestOperationId === undefined || item.latestDecisionOperationId !== expectedLatestOperationId) {
    throw new WorkbookWriteError("A newer review decision may be available. Refresh the queue before saving.", 409);
  }
  return {
    requests: [appendRow(journal.sheetId, [requestId, transactionId, decision, note, now, access.actor, JSON.stringify(expected)])],
    audit: [transactionId, "", decision],
  };
}

export function writeWorkbookEdit(access: WorkbookWriteAccess, edit: WorkbookEdit): Promise<EditReceipt> {
  return withWorkbookWrite(access, async () => {
    const tabs = await workbookTabs(access);
    const history = tab(tabs, "Change History");
    await verifyHeaders(access, auditHeaderRange, auditHeaders);
    const [rows] = await readSheetValues(access, ["'Change History'!A2:G5002"]);
    const digest = createHash("sha256").update(JSON.stringify(edit)).digest("hex");
    const matches = rows.filter(([id]) => id === edit.requestId);
    const value: EditReceipt = { id: edit.requestId, ...(edit.type === "dashboard.save" ? { revision: edit.requestId } : {}) };
    if (matches.length) {
      const [entry] = matches;
      if (matches.length !== 1 || entry[1] !== digest || entry[2] !== edit.type || entry[4] !== access.actor || entry[5] !== "completed") {
        throw new WorkbookWriteError("This operation ID already belongs to another change.", 409);
      }
      return { requests: [], value };
    }
    if (rows.length >= 5000) throw new WorkbookWriteError("Change History needs maintenance before more edits.", 422);

    const now = new Date().toISOString();
    const mutation = await planEdit(access, tabs, edit, now);
    return {
      requests: [...mutation.requests, appendRow(history.sheetId, [
        edit.requestId, digest, edit.type, now, access.actor, "completed", JSON.stringify(value), ...mutation.audit,
      ])],
      value,
    };
  });
}
