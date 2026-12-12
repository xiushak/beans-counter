import "server-only";

import { createHash } from "node:crypto";
import { buildReviewQueue, reviewDecisionHeader } from "@/lib/review/queue";
import { MONTH_REGISTRY_RANGE, recordIdColumn, resolveRegisteredMonth } from "@/lib/transactions/data";
import type { WorkbookWriteAccess } from "./access";
import type { EditReceipt, WorkbookEdit } from "./schema";
import {
  appendRow, literalText, readGridRow, readSheetValues, updateRow, withWorkbookWrite, workbookTabs,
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

async function correctTransaction(access: WorkbookWriteAccess, tabs: WorkbookTab[],
  payload: Extract<WorkbookEdit, { type: "transaction.correct" }>["payload"]): Promise<Mutation> {
  const month = tab(tabs, payload.sheet);
  const column = recordIdColumn(process.env.BUDGET_RECORD_ID_COLUMN);
  if (!column) throw new WorkbookWriteError("Transaction record IDs haven’t been configured.", 422);
  const [registry, ids] = await readSheetValues(access, [
    MONTH_REGISTRY_RANGE, "'" + month.title + "'!" + column + "5:" + column,
  ]);
  if (resolveRegisteredMonth(registry, month.sheetId) !== month.title || ids[0]?.[0] !== "Beans Record ID") {
    throw new WorkbookWriteError("This month isn’t configured for direct corrections.", 422);
  }
  const matches = ids.flatMap(([value], index) => value === payload.recordId ? [index + 5] : []);
  if (matches.length !== 1 || matches[0] < 6) {
    throw new WorkbookWriteError("The transaction could not be located uniquely.", 409);
  }
  const row = matches[0];
  const prefix = "'" + month.title + "'!";
  await verifyHeaders(access, prefix + "L5:O5", ["Spending Category", "Subcategory", "Tags", "Memo"]);
  const [idCell] = await readGridRow(access, prefix + column + row);
  const [dateCell] = await readGridRow(access, prefix + "B" + row);
  const cells = await readGridRow(access, prefix + "L" + row + ":O" + row);
  const date = dateCell?.userEnteredValue?.numberValue;
  if (literalText(idCell) !== payload.recordId || typeof date !== "number" || !Number.isInteger(date) || date < 1) {
    throw new WorkbookWriteError("The transaction moved or changed. Reopen it before saving.", 409);
  }

  const requests: SheetRequest[] = [];
  for (const [index, field] of correctionFields.entries()) {
    const value = payload.changes[field];
    if (value === undefined) continue;
    const current = literalText(cells[index]);
    if (current === undefined || current !== payload.expected[field]) {
      throw new WorkbookWriteError("The transaction changed. Reopen it before saving.", 409);
    }
    if (current !== value) requests.push(updateRow(month.sheetId, row, 12 + index, [value]));
  }
  return { requests, audit: [month.title + "/" + payload.recordId, JSON.stringify(payload.expected), JSON.stringify(payload.changes)] };
}

async function planEdit(access: WorkbookWriteAccess, tabs: WorkbookTab[], edit: WorkbookEdit, now: string): Promise<Mutation> {
  const { requestId } = edit;
  if (edit.type === "transaction.correct") return correctTransaction(access, tabs, edit.payload);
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
  const [[header, ...decisions], [rows]] = await Promise.all([
    readSheetValues(access, ["'Review Decisions'!A1:A5002"]).then(([values]) => values),
    readSheetValues(access, ["'Transaction Review'!A6:H4500"]),
  ]);
  if (header?.[0] !== "Operation ID" || decisions.length >= 5000) {
    throw new WorkbookWriteError("The review journal needs maintenance before adding another decision.", 422);
  }
  const { transactionId, expected, decision, note } = edit.payload;
  const item = buildReviewQueue(rows, [], "sheets").items.find((item) => item.canPropose && item.transactionId === transactionId);
  if (!item || item.dateSerial !== expected.dateSerial || item.merchant !== expected.merchant ||
      item.amountMinor !== expected.amountMinor || item.alertStatus !== expected.alertStatus || item.reason !== expected.reason) {
    throw new WorkbookWriteError("The review item changed. Refresh the queue before saving.", 409);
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
