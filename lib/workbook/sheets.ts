import "server-only";

import { randomUUID } from "node:crypto";
import type { ReportUnavailableReason } from "../reports/types";
import { classifySheetsFailure } from "../sheets/read-failure";
export type WorkbookReadAccess = { id: string; token: string };
export type WorkbookWriteAccess = WorkbookReadAccess & { actor: string };

type GridCell = {
  userEnteredValue?: { stringValue?: string; numberValue?: number; boolValue?: boolean; formulaValue?: string };
  effectiveValue?: { stringValue?: string; numberValue?: number; boolValue?: boolean };
  dataValidation?: {
    condition?: { type?: string; values?: { userEnteredValue?: string }[] };
    strict?: boolean;
    showCustomUi?: boolean;
  };
};

export type WorkbookTab = {
  sheetId: number;
  title: string;
  gridProperties: { rowCount: number; columnCount: number };
};

export type SheetRequest = Record<string, unknown>;

export class WorkbookWriteError extends Error {
  constructor(message: string, readonly status: 409 | 422 | 503, readonly uncertain = false) {
    super(message);
  }
}

export class WorkbookReadError extends WorkbookWriteError {
  constructor(message: string, readonly reason: ReportUnavailableReason) {
    super(message, 503);
  }
}

async function call(access: WorkbookReadAccess, suffix: string, query?: URLSearchParams, requests?: SheetRequest[]) {
  const url = new URL("https://sheets.googleapis.com/v4/spreadsheets/" + encodeURIComponent(access.id) + suffix);
  if (query) url.search = query.toString();
  return fetch(url, {
    method: requests ? "POST" : "GET",
    headers: {
      Authorization: "Bearer " + access.token,
      ...(requests ? { "Content-Type": "application/json" } : {}),
    },
    body: requests ? JSON.stringify({ requests }) : undefined,
    cache: "no-store",
    signal: AbortSignal.timeout(8_000),
  });
}

async function read(access: WorkbookReadAccess, suffix: string, query: URLSearchParams) {
  const response = await call(access, suffix, query);
  if (!response.ok) throw new WorkbookReadError("The workbook could not be read.", await classifySheetsFailure(response));
  return response.json();
}

export async function workbookTabs(access: WorkbookReadAccess): Promise<WorkbookTab[]> {
  const result = await read(access, "", new URLSearchParams({
    fields: "sheets(properties(sheetId,title,gridProperties(rowCount,columnCount)))",
  }));
  if (!Array.isArray(result?.sheets)) throw new WorkbookReadError("The workbook tabs could not be read.", "workbook-data");
  return result.sheets.map(({ properties }: { properties: WorkbookTab }) => properties);
}

export async function readSheetValues(access: WorkbookReadAccess, ranges: string[], valueRenderOption: "UNFORMATTED_VALUE" | "FORMULA" = "UNFORMATTED_VALUE"): Promise<unknown[][][]> {
  if (!ranges.length) return [];
  const params = new URLSearchParams({ valueRenderOption, dateTimeRenderOption: "SERIAL_NUMBER" });
  for (const range of ranges) params.append("ranges", range);
  const result = await read(access, "/values:batchGet", params);
  if (!Array.isArray(result?.valueRanges) || result.valueRanges.length !== ranges.length) {
    throw new WorkbookReadError("The workbook ranges could not be read.", "workbook-data");
  }
  const rows: unknown[][][] = result.valueRanges.map((range: { values?: unknown[][] } | null) => range?.values ?? []);
  if (!rows.every((range) => Array.isArray(range) && range.every(Array.isArray))) {
    throw new WorkbookReadError("The workbook ranges could not be read.", "workbook-data");
  }
  return rows;
}

export async function readGridRows(access: WorkbookWriteAccess, range: string, fields = "userEnteredValue,effectiveValue"): Promise<GridCell[][]> {
  const result = await read(access, "", new URLSearchParams({
    ranges: range,
    fields: `sheets(data(rowData(values(${fields}))))`,
  }));
  return result.sheets?.[0]?.data?.[0]?.rowData?.map(({ values }: { values?: GridCell[] }) => values ?? []) ?? [];
}

export async function readGridRow(access: WorkbookWriteAccess, range: string): Promise<GridCell[]> {
  return (await readGridRows(access, range))[0] ?? [];
}

export async function readColumnSamples(access: WorkbookWriteAccess, ranges: string[]) {
  const params = new URLSearchParams({
    fields: "sheets(properties(sheetId),data(startRow,rowData(values(userEnteredValue,dataValidation))))",
  });
  for (const range of ranges) params.append("ranges", range);
  const result = await read(access, "", params);
  type SheetData = {
    properties: { sheetId: number };
    data?: { startRow?: number; rowData?: { values?: GridCell[] }[] }[];
  };
  const sheets: SheetData[] = result.sheets ?? [];
  return new Map(sheets.map(({ properties, data }) => [
    properties.sheetId,
    new Map(data?.flatMap(({ startRow = 0, rowData }) =>
      rowData?.map(({ values }, index) => [startRow + index + 1, values?.[0]] as const) ?? [])),
  ]));
}

export function literalText(cell: GridCell | undefined) {
  return !cell?.userEnteredValue && !cell?.effectiveValue ? "" : cell?.userEnteredValue?.stringValue;
}

export function effectiveValue(cell: GridCell | undefined) {
  return cell?.effectiveValue?.numberValue ?? cell?.effectiveValue?.stringValue ?? cell?.effectiveValue?.boolValue;
}

function literalRow(values: readonly (string | boolean | number)[]) {
  return { values: values.map((value) => {
    if (value === "") return {};
    if (typeof value === "number") return { userEnteredValue: { numberValue: value } };
    if (typeof value === "boolean") return { userEnteredValue: { boolValue: value } };
    return { userEnteredValue: { stringValue: value } };
  }) };
}

export function updateRow(sheetId: number, row: number, column: number, values: readonly (string | boolean | number)[]): SheetRequest {
  return { updateCells: {
    start: { sheetId, rowIndex: row - 1, columnIndex: column - 1 },
    rows: [literalRow(values)], fields: "userEnteredValue",
  }};
}

export function appendRow(sheetId: number, values: readonly string[]): SheetRequest {
  return { appendCells: { sheetId, rows: [literalRow(values)], fields: "userEnteredValue" } };
}

export async function batchWrite(access: WorkbookWriteAccess, requests: SheetRequest[]) {
  if (!requests.length) return;
  const response = await call(access, ":batchUpdate", undefined, requests);
  if (!response.ok) {
    throw new WorkbookWriteError("Google Sheets could not confirm the changes.", 503, response.status >= 500 || response.status === 408);
  }
}

// Sheets metadata IDs are unique within a spreadsheet, including across function instances.
const lockId = 1_796_380_841;
const lockKey = "beans-counter-web-edit";
const leaseMs = 180_000;

function release(access: WorkbookWriteAccess, metadataValue: string) {
  return batchWrite(access, [{ deleteDeveloperMetadata: { dataFilter: { developerMetadataLookup: {
    metadataId: lockId, metadataKey: lockKey, metadataValue,
  } } } }]);
}

async function acquire(access: WorkbookWriteAccess) {
  const expires = Date.now() + leaseMs;
  const metadataValue = expires + ":" + randomUUID();
  const requests = [{ createDeveloperMetadata: { developerMetadata: {
    metadataId: lockId, metadataKey: lockKey, metadataValue, location: { spreadsheet: true }, visibility: "PROJECT",
  } } }];
  const response = await call(access, ":batchUpdate", undefined, requests);
  if (response.ok) return { expires, metadataValue };

  if (response.status === 400 || response.status === 409) {
    const prior = await call(access, "/developerMetadata/" + lockId);
    if (prior.ok) {
      const metadata = await prior.json();
      if (metadata.metadataKey === lockKey && typeof metadata.metadataValue === "string" &&
          /^\d{13}:[\da-f-]{36}$/.test(metadata.metadataValue) && Number(metadata.metadataValue.split(":")[0]) < Date.now()) {
        await release(access, metadata.metadataValue);
        const retry = await call(access, ":batchUpdate", undefined, requests);
        if (retry.ok) return { expires, metadataValue };
      }
      throw new WorkbookWriteError("Another workbook save is in progress. Try again shortly.", 503);
    }
  }
  throw new WorkbookWriteError("The workbook could not be locked for editing.", 503);
}

export async function withWorkbookWrite<T>(
  access: WorkbookWriteAccess,
  update: () => Promise<{ requests: SheetRequest[]; value: T }>,
): Promise<T> {
  const lock = await acquire(access);
  let commitInFlight = false;
  try {
    const { requests, value } = await update();
    if (Date.now() + 10_000 >= lock.expires) {
      throw new WorkbookWriteError("The workbook save timed out. Try again.", 503);
    }
    commitInFlight = requests.length > 0;
    await batchWrite(access, requests);
    commitInFlight = false;
    return value;
  } catch (error) {
    // Keep the lease if a network or server failure left the batch outcome uncertain.
    if (error instanceof WorkbookWriteError && !error.uncertain) commitInFlight = false;
    throw error;
  } finally {
    if (!commitInFlight) await release(access, lock.metadataValue).catch(() => {});
  }
}
