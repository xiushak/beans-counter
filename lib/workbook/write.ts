import "server-only";

import { createHash, randomUUID } from "node:crypto";
import { attachReviewDecisions, buildReviewQueue, matchesReviewSnapshot, reviewDecisionHeader, reviewDecisionRange } from "@/lib/review/queue";
import {
  CANONICAL_HEADER, editMarkerColumn, editMarkerHeader, MONTH_REGISTRY_RANGE,
  recordIdColumn, recordIdHeader, resolveRegisteredMonth, sourceIdentity,
} from "@/lib/transactions/data";
import { CATEGORY_RULE_OPTIONS_RANGE, categoryRuleOptions, merchantRuleKey, MERCHANT_RULES_RANGE, merchantRuleHeaders } from "@/lib/review/merchant-rules";
import { isUuid, type EditReceipt, type WorkbookEdit } from "./schema";
import type { WorkbookWriteAccess } from "./access";
import {
  appendRow, effectiveValue, literalText, readGridRow, readSheetValues, updateRow, withWorkbookWrite, workbookTabs,
  WorkbookWriteError, type SheetRequest, type WorkbookTab,
} from "./sheets";

const auditHeaders = [
  "Operation ID", "Operation SHA-256", "Type", "Applied At", "Actor", "State", "Result", "Target", "Before", "After",
];
const layoutHeaders = ["Revision", "Charts"];
const tabDefinitions = [
  { title: "Change History", headers: auditHeaders, rowCount: 5002 },
  { title: "Dashboard Config", headers: layoutHeaders, rowCount: 2 },
  { title: "Review Decisions", headers: reviewDecisionHeader, rowCount: 5002 },
];
const editMarkerColumnNumber = 29;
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

async function addMerchantRule(access: WorkbookWriteAccess, tabs: WorkbookTab[],
  payload: Extract<WorkbookEdit, { type: "merchant.rule.add" }>["payload"]): Promise<Mutation> {
  const review = tab(tabs, "Transaction Review");
  const [[header, ...rules], settings] = await readSheetValues(access, [MERCHANT_RULES_RANGE, CATEGORY_RULE_OPTIONS_RANGE]);
  if (!merchantRuleHeaders.every((name, index) => header?.[index] === name)) {
    throw new WorkbookWriteError("The workbook merchant rule headers changed.", 422);
  }
  const option = categoryRuleOptions(settings).find(({ category }) => category === payload.category);
  if (!option || (payload.subcategory && !option.subcategories.includes(payload.subcategory))) {
    throw new WorkbookWriteError("Choose a category and subcategory from Category Settings.", 422);
  }
  const key = merchantRuleKey(payload.merchant);
  if (rules.some(([merchant]) => typeof merchant === "string" && merchantRuleKey(merchant) === key)) {
    throw new WorkbookWriteError("A rule already exists for this merchant. Open Transaction Review in Sheets to change it.", 409);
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
  const { requestId } = edit;
  if (edit.type === "transaction.correct") return correctTransaction(access, tabs, edit.payload);
  if (edit.type === "merchant.rule.add") return addMerchantRule(access, tabs, edit.payload);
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
    await verifyHeaders(access, "'Change History'!A1:J1", auditHeaders);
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
