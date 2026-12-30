import { batchLimit } from "@/lib/review/bulk";
import { bulkSnapshots } from "@/lib/review/bulk-snapshot";
import { getOwnerWorkbookSource } from "@/lib/reports/owner-source";
import { readCategoryOptions } from "@/lib/review/owner-categories";
import type { CategoryPreview, CategoryRow } from "@/lib/review/category-preview";
import { SPLIT_HEADERS } from "@/lib/planning/data";
import { categoryOverrideHeaders, categoryOverrideRange, categoryOverrideTab, readCategoryOverride } from "@/lib/transactions/category-overrides";
import { indexTransactionsById, isTransactionKey, parseTransactions, TRANSACTION_RANGE } from "@/lib/transactions/data";
import { isTransactionDeleted } from "@/lib/transactions/deletion";
import { readTransactionDeletions } from "@/lib/transactions/deletion-workbook";
import { splitRange } from "@/lib/transactions/splits";
import { getWorkbookWriteAccess } from "@/lib/workbook/access";
import { hasWorkbookEditHistory } from "@/lib/workbook/history";
import { readSheetValues, workbookTabs } from "@/lib/workbook/sheets";

const headers = { "Cache-Control": "private, no-store" };
const unavailable = (status: number) => Response.json({ error: "Edit preview unavailable." }, { status, headers });

export async function GET(request: Request) {
  const source = await getOwnerWorkbookSource();
  if (source.kind !== "sheets") return unavailable(source.kind === "signed-out" ? 401 : 403);
  try {
    const access = await getWorkbookWriteAccess(source.owner);
    if (!access) return unavailable(403);
    const tabs = await workbookTabs(access);
    const params = new URL(request.url).searchParams;
    const mode = params.get("mode");
    if (mode === "reimbursement" || mode === "tags") {
      const keys = new Set(params.getAll("key"));
      if (!keys.size || keys.size > batchLimit || ![...keys].every(isTransactionKey)) return unavailable(400);
      const [[raw], deleted, canSave] = await Promise.all([
        readSheetValues(access, [TRANSACTION_RANGE]), readTransactionDeletions(source.accessToken, tabs),
        hasWorkbookEditHistory(access, tabs),
      ]);
      if (!canSave) return unavailable(403);
      const ledger = parseTransactions(raw);
      const active = ledger.filter(tx => keys.has(tx.summary.key) && !isTransactionDeleted(deleted, tx.cells[11]));
      return Response.json(await bulkSnapshots(access, tabs, mode, ledger, active), { headers });
    }
    if (mode !== "category") return unavailable(400);
    const hasOverrides = tabs.some(tab => tab.title === categoryOverrideTab);
    const [[ledger, splits, overrides = [categoryOverrideHeaders]], categories, deleted, canSave] = await Promise.all([
      readSheetValues(access, [TRANSACTION_RANGE, splitRange, ...(hasOverrides ? [categoryOverrideRange] : [])]),
      readCategoryOptions(source.accessToken),
      readTransactionDeletions(source.accessToken, tabs),
      hasWorkbookEditHistory(access, tabs),
    ]);
    if (!canSave || !categories.length || !SPLIT_HEADERS.every((name, i) => splits[0]?.[i] === name) ||
        !categoryOverrideHeaders.every((name, i) => overrides[0]?.[i] === name)) return unavailable(503);
    const transactions = parseTransactions(ledger);
    const byId = indexTransactionsById(transactions);
    const split = new Set(splits.slice(1).map(row => row[0]));
    const saved = new Map<string, (readonly unknown[])[]>();
    for (const row of overrides.slice(1)) {
      const id = row[0];
      if (typeof id !== "string" || !id) continue;
      const matches = saved.get(id) ?? [categoryOverrideHeaders];
      matches.push(row);
      saved.set(id, matches);
    }
    const rows: CategoryRow[] = [];
    for (const tx of transactions) {
      const id = tx.cells[11];
      if (isTransactionDeleted(deleted, id)) continue;
      const { key, date, amountMinor, merchant, card, category, subcategory } = tx.summary;
      const override = typeof id === "string" ? readCategoryOverride(saved.get(id) ?? [categoryOverrideHeaders], id) : undefined;
      const identity = typeof id === "string" && byId.get(id) === tx && override
        ? { transactionId: id, revision: override.revision } : undefined;
      rows.push({ key, date, amountMinor, merchant, card, category, subcategory, identity,
        protected: !!identity && !!override?.category, split: split.has(id) });
    }
    return Response.json({ rows, categories } satisfies CategoryPreview, { headers });
  } catch {
    return unavailable(503);
  }
}
