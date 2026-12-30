import { coverageFor } from "./coverage";
import { categoryGroups, categoryMatcher, childKey, parseChild } from "../reports/category-filters";
import { createHash } from "node:crypto";
import { transactionIdFromEmail } from "./category-overrides";
import { isUuid } from "../workbook/schema";
import { isIsoDay, isMonth } from "../reports/date-filters";
import { isSheetErrorText } from "../sheets/cells";
import { MAX_CATEGORY_LENGTH, type TransactionEditFields, type TransactionFilters, type TransactionSummary } from "./types";

export const TRANSACTION_RANGE = "'Budget Data'!AH5:AW4000";
export const MONTH_REGISTRY_RANGE = "'Category Settings'!A24:B60";
export const TRANSACTION_HEADER = [
  "Date", "Time (ET)", "Card", "Card ending", "Merchant", "Type", "Amount (USD)", "Status",
  "Category", "Subcategory", "Tags", "Transaction ID", "Monthly tab", "Email", "Additional email", "Memo",
] as const;

export const CANONICAL_HEADER = [
  "Transaction date", "Transaction time (ET)", "Card", "Card ending", "Merchant", "Type", "Amount (USD)",
  "Status", "Gmail source", "Additional Gmail source", "Spending Category", "Subcategory", "Tags", "Memo",
];

const MILLISECONDS_PER_DAY = 86_400_000;
const SHEETS_UNIX_EPOCH = 25_569;

const SINGLE_FILTER_KEYS = ["q", "month", "from", "to", "page", "deleted"] as const;
const IDENTITY_COLUMNS = [0, 1, 2, 3, 4, 5, 6, 7, 11, 12, 13, 14] as const;

type RangeRows = readonly (readonly unknown[])[];

export type ParsedTransaction = {
  bank?: true;
  manual?: import("../workbook/schema").ManualEntry;
  summary: TransactionSummary;
  cells: readonly unknown[];
  sourceIndex: number;
  memo?: string;
};

export function isTransactionKey(key: string): boolean {
  return /^[A-Za-z0-9_-]{43}$/.test(key);
}

export function parseTransactionFilters(params: URLSearchParams): TransactionFilters | null {
  if (SINGLE_FILTER_KEYS.some((key) => params.getAll(key).length > 1)) return null;
  const q = (params.get("q") ?? "").trim();
  const selections = (key: string) => [...new Set(params.getAll(key).map(value => value.trim()).filter(Boolean))];
  const card = selections("card");
  const category = selections("category");
  const subcategory = selections("subcategory");
  const child: string[] = [];
  for (const value of selections("child")) {
    const pair = parseChild(value);
    if (!pair) return null;
    child.push(childKey(...pair));
  }
  const month = params.get("month") ?? "";
  const from = params.get("from") ?? "";
  const to = params.get("to") ?? "";
  const page = params.get("page") ?? "1";
  const deleted = params.get("deleted");
  if ((deleted !== null && deleted !== "1") || q.length > 150 || card.some(value => value.length > 150) ||
    [...category, ...subcategory].some(value => value.length > MAX_CATEGORY_LENGTH) ||
    (month && !isMonth(month)) || (from && !isIsoDay(from)) || (to && !isIsoDay(to)) ||
    (from && to && from > to) || !/^[1-9]\d{0,3}$/.test(page)) return null;

  return { q, month, from, to, card, category, subcategory, child, page: Number(page), ...(deleted === "1" ? { deleted } : {}) };
}

function assertHeader(rows: RangeRows, expected: readonly string[]) {
  if (!expected.every((header, index) => rows[0]?.[index] === header)) {
    throw new Error("Unexpected transaction columns");
  }
}

function textCell(value: unknown): string | undefined {
  if (value == null || value === "") return undefined;
  if (typeof value !== "string" || isSheetErrorText(value)) throw new Error("Invalid transaction text");
  return value;
}

function transactionDate(value: unknown): string {
  if (typeof value !== "number" || !Number.isInteger(value) || value <= 0 || value > 2_958_465) {
    throw new Error("Invalid transaction date");
  }
  return new Date((value - SHEETS_UNIX_EPOCH) * MILLISECONDS_PER_DAY).toISOString().slice(0, 10);
}

export function transactionTime(value: unknown): string | undefined {
  if (typeof value !== "number") return textCell(value);
  if (!Number.isFinite(value) || value < 0 || value >= 1) throw new Error("Invalid transaction time");

  const seconds = Math.min(86_399, Math.round(value * 86_400));
  const hour = String(Math.floor(seconds / 3_600)).padStart(2, "0");
  const minute = String(Math.floor(seconds / 60) % 60).padStart(2, "0");
  const second = String(seconds % 60).padStart(2, "0");
  return `${hour}:${minute}:${second}`;
}

function transactionAmount(value: unknown): number {
  if (typeof value !== "number") throw new Error("Invalid transaction amount");
  const scaled = value * 100;
  const cents = Math.round(scaled);
  if (!Number.isSafeInteger(cents) || Math.abs(scaled - cents) > Math.max(1e-8, Math.abs(scaled) * Number.EPSILON)) {
    throw new Error("Invalid transaction amount precision");
  }

  return cents === 0 ? 0 : cents;
}

function cardEnding(value: unknown): string | undefined {
  if (typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= 9_999) {
    return String(value).padStart(4, "0");
  }
  return textCell(value)?.match(/\d{4}$/)?.[0];
}

export const editMarkerColumn = "AC";
export const editMarkerHeader = "App edit";
export const recordIdHeader = "Beans Record ID";

function transactionKey(cells: readonly unknown[], suffix = "") {
  return createHash("sha256").update(JSON.stringify(cells)).update(suffix).digest("base64url");
}

function legacyIdentity(cells: readonly unknown[]) {
  return [...cells.slice(0, 8), ...cells.slice(11, 15)];
}

function matchesLegacyKey(identity: readonly unknown[], key: string, sourceIndex: number): boolean {
  return transactionKey(identity) === key || transactionKey(identity, `:${sourceIndex}`) === key;
}

export function findTransaction(transactions: readonly ParsedTransaction[], key: string) {
  return transactions.find((row) => row.summary.key === key) ??
    transactions.find(({ cells, sourceIndex }) => matchesLegacyKey(["transaction-detail-v2", ...IDENTITY_COLUMNS.map(c=>cells[c]??"")],key,sourceIndex)) ??
    transactions.find(({ cells, sourceIndex }) => matchesLegacyKey(legacyIdentity(cells), key, sourceIndex)) ??
    transactions.find(({ cells, sourceIndex }) => matchesLegacyKey(cells.slice(0, 16), key, sourceIndex)) ??
    transactions.find(({ cells, sourceIndex }) => {
      // A memo may have filled trailing blanks that Sheets previously omitted.
      const identity = legacyIdentity(cells);
      while (identity.length > 8 && (identity.at(-1) ?? "") === "") {
        identity.pop();
        if (matchesLegacyKey(identity, key, sourceIndex)) return true;
      }
      return false;
    });
}

export function parseTransactions(rows: RangeRows): ParsedTransaction[] {
  assertHeader(rows, TRANSACTION_HEADER);
  const keys = new Set<string>();

  return rows.slice(1).flatMap((cells, index) => {
    if (cells.every((value) => value == null || value === "")) return [];
    // Fixed positions keep links stable when Sheets omits trailing blanks.
    // Version the input so a normalized key cannot take over a legacy link for a different row.
    const identity = cells[11] && cells[11] === transactionIdFromEmail(cells[13])
      ? ["transaction-detail-v3", cells[11]]
      : ["transaction-detail-v2", ...IDENTITY_COLUMNS.map((column) => cells[column] ?? "")];
    const digest = transactionKey(identity);
    const key = keys.has(digest) ? transactionKey(identity, `:${index}`) : digest;
    keys.add(digest);

    return [{
      summary: {
        key,
        date: transactionDate(cells[0]),
        timeEt: transactionTime(cells[1]),
        card: textCell(cells[2])?.trim() || "Unknown card",
        cardEnding: cardEnding(cells[3]),
        merchant: textCell(cells[4]) || "Unknown merchant",
        type: textCell(cells[5]) || "Unclassified",
        amountMinor: transactionAmount(cells[6]),
        status: textCell(cells[7]),
        category: textCell(cells[8])?.trim() || undefined,
        subcategory: textCell(cells[9]),
        tags: textCell(cells[10]),
      },
      cells,
      sourceIndex: index,
      memo: textCell(cells[15]),
    }];
  });
}

// Only rows constructed by the checking and manual adapters may bypass the Gmail identity check.
export function expenseIndex(transactions: readonly ParsedTransaction[]) {
  const index = indexTransactionsById(transactions.filter(t => !t.bank && !t.manual));
  for (const tx of transactions) {
    if (!tx.bank && !tx.manual) continue;
    const id = String(tx.cells[11]);
    index.set(id, index.has(id) || tx.manual?.deleted ? null : tx);
  }
  return index;
}

export function indexTransactionsById(transactions: readonly ParsedTransaction[], fixture = false) {
  const byId = new Map<string, ParsedTransaction | null>();
  for (const transaction of transactions) {
    const id = transaction.cells[11];
    const emailId = fixture ? undefined : transactionIdFromEmail(transaction.cells[13]);
    if (emailId && emailId !== id) byId.set(emailId, null);
    if (typeof id !== "string" || !id) continue;
    byId.set(id, (fixture || id === emailId) && !byId.has(id) ? transaction : null);
  }
  return byId;
}

export function filterTransactionRows<T extends { summary?: TransactionSummary; memo?: string; transactionId?: string }>(
  transactions: readonly T[], filters: TransactionFilters, pageSize = 30,
) {
  const q = filters.q.toLowerCase();
  const cards = new Set(filters.card);
  const matchesCategory = categoryMatcher(filters.category, filters.child);
  const subcategories = new Set(filters.subcategory);
  const matches = transactions.filter(({ summary, memo, transactionId }) => {
    if (!summary) {
      return !filters.month && !filters.from && !filters.to && !cards.size && !filters.category.length && !filters.child.length && !subcategories.size &&
        (!q || transactionId?.includes(q));
    }
    if (filters.month && !summary.date.startsWith(filters.month)) return false;
    if ((filters.from && summary.date < filters.from) || (filters.to && summary.date > filters.to)) return false;
    if (cards.size && !cards.has(summary.card)) return false;
    if (!matchesCategory(summary)) return false;
    if (subcategories.size && !subcategories.has(summary.subcategory?.trim() ?? "")) return false;
    return !q || [summary.merchant, summary.card, summary.cardEnding, summary.type, summary.status,
      summary.category, summary.subcategory, summary.tags, memo, transactionId].some((value) => value?.toLowerCase().includes(q));
  }).sort((a, b) => (b.summary?.date ?? "").localeCompare(a.summary?.date ?? ""));
  const pageCount = Math.max(1, Math.ceil(matches.length / pageSize));
  const page = Math.min(filters.page, pageCount);
  const start = (page - 1) * pageSize;
  const facets = (values: (string | undefined)[]) => [...new Set(values.filter((value): value is string => Boolean(value)))].sort();

  return {
    coverage:coverageFor(matches.flatMap(row=>row.summary?[row.summary]:[])),
    rows: matches.slice(start, start + pageSize),
    total: matches.length,
    page,
    pageCount,
    groups: categoryGroups(transactions.flatMap(({ summary }) => summary ? [summary] : []), filters.category, filters.child),
    cards: facets(transactions.map(({ summary }) => summary?.card)),
    categories: facets(transactions.map(({ summary }) => summary?.category)),
    subcategories: facets(transactions.map(({ summary }) => summary?.subcategory?.trim())),
  };
}

export function filterTransactions(transactions: readonly ParsedTransaction[], filters: TransactionFilters, pageSize?: number) {
  const { rows, ...pagination } = filterTransactionRows(transactions, filters, pageSize);
  return { ...pagination, items: rows.map(({ summary }) => summary) };
}

export function parseWorkbookLocator(value: unknown, workbookId: string) {
  if (typeof value !== "string" || !/^[A-Za-z0-9_-]+$/.test(workbookId)) return null;

  let url: URL;
  try { url = new URL(value); } catch { return null; }
  if (url.origin !== "https://docs.google.com" || url.username || url.password || url.search ||
    url.pathname !== `/spreadsheets/d/${workbookId}/edit`) return null;

  const match = /^#gid=(\d{1,10})&range=B([1-9]\d{0,4})$/.exec(url.hash);
  if (!match) return null;
  const row = Number(match[2]);
  if (row < 6 || row > 4_000) return null;
  return { sheetId: Number(match[1]), row, href: url.href };
}

export function safeGmailLink(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;

  let url: URL;
  try { url = new URL(value); } catch { return undefined; }
  if (url.origin !== "https://mail.google.com" || url.username || url.password ||
    !/^\/mail(?:\/u(?:\/\d+)?)?\/$/.test(url.pathname) ||
    !/^#(?:all|inbox)\/[A-Za-z0-9_-]{1,150}$/.test(url.hash)) return undefined;

  const account = url.searchParams.get("authuser");
  url.search = "";
  if (account && (/^\d{1,3}$/.test(account) || /^[\w.+-]+@[\w.-]+\.[A-Za-z]{2,}$/.test(account))) {
    url.searchParams.set("authuser", account);
  }
  return url.href;
}

export function resolveRegisteredMonth(registry: RangeRows, sheetId: number): string | undefined {
  assertHeader(registry, ["Transaction tabs", "Sheet ID"]);
  const registrations = registry.slice(1);
  const sheetMatches = registrations.filter((row) => row[1] === sheetId);
  const month = sheetMatches[0]?.[0];
  if (sheetMatches.length !== 1 || typeof month !== "string" || !isMonth(month)) return undefined;
  return registrations.filter((row) => row[0] === month).length === 1 ? month : undefined;
}

export function recordIdColumn(value: string | undefined): string | undefined {
  const column = value?.trim().toUpperCase();
  return column && /^(?:A[B-Z]|[B-Z][A-Z]|[A-Z]{3})$/.test(column) ? column : undefined;
}

const SOURCE_FIELDS = [[0, 0], [1, 1], [2, 2], [3, 3], [4, 4], [5, 5], [6, 6], [7, 7],
  [10, 12], [13, 8], [14, 9], [15, 13]] as const;

export function sourceIdentity(row: readonly unknown[]): string {
  const values = SOURCE_FIELDS.map(([, canonicalIndex]) => row[canonicalIndex] ?? "");
  return createHash("sha256").update(JSON.stringify(values)).digest("base64url");
}

export function hasAmbiguousSource(transaction: ParsedTransaction, transactions: readonly ParsedTransaction[]): boolean {
  return transactions.some((other) => other !== transaction && SOURCE_FIELDS.every(([index]) =>
    (transaction.cells[index] ?? "") === (other.cells[index] ?? "")));
}

export function validateEditSnapshot(normalized: readonly unknown[], headers: RangeRows, source: RangeRows,
  idHeader: RangeRows, idValue: RangeRows): { recordId: string; identity: string; fields: TransactionEditFields } | undefined {
  assertHeader(headers, CANONICAL_HEADER);
  const recordId = idValue[0]?.[0];
  const row = source[0];
  if (idHeader[0]?.[0] !== recordIdHeader || !isUuid(recordId) || !row ||
    !SOURCE_FIELDS.every(([normalizedIndex, canonicalIndex]) =>
      (normalized[normalizedIndex] ?? "") === (row[canonicalIndex] ?? ""))) return undefined;

  // The normalized category can reflect a merchant rule. Conflicts compare the actual canonical cells.
  const fields = {
    category: textCell(row[10]) ?? "",
    subcategory: textCell(row[11]) ?? "",
    tags: textCell(row[12]) ?? "",
    memo: textCell(row[13]) ?? "",
  };
  if (Object.entries(fields).some(([field, value]) => value.includes("\u0000") || value.length > (field === "memo" ? 1000 : 250))) {
    return undefined;
  }
  return { recordId, identity: sourceIdentity(row), fields };
}
