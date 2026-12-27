import { createHash } from "node:crypto";
import { transactionIdFromEmail } from "../transactions/category-overrides";
import type { ParsedTransaction } from "../transactions/data";
import { isTransactionDeleted, type TransactionDeletions } from "../transactions/deletion";

export const venmoRange = "'Venmo Activity'!A6:P1000";
export const venmoCategories = "'Category Settings'!A6:A21";
export const venmoHeaders = ["Date", "Direction", "Counterparty", "Amount (USD)", "Venmo memo", "Funding source",
  "Category", "Subcategory", "Treatment", "Linked charge ID", "Suggested ID", "Match evidence / review note",
  "Venmo transaction ID", "Email URL", "Gmail", "Tags"];

export function venmoQueue(rows: readonly (readonly unknown[])[], categories: readonly (readonly unknown[])[],
  transactions: Map<string, ParsedTransaction | null>, deletions: TransactionDeletions) {
  if (!venmoHeaders.every((name, i) => rows[0]?.[i] === name)) throw Error("Unexpected Venmo headers");
  const ids = new Map<unknown, number>(), emails = new Map<string, number>();
  for (const row of rows.slice(1)) {
    const email = transactionIdFromEmail(row[13]);
    ids.set(row[12], (ids.get(row[12]) ?? 0) + 1);
    if (email) emails.set(email, (emails.get(email) ?? 0) + 1);
  }
  const items = rows.slice(1).flatMap((row, index) => {
    if (row[8] !== "Review") return [];
    const [day, direction, name, amount, memo] = row;
    const id = row[12], email = transactionIdFromEmail(row[13]);
    const valid = typeof id === "string" && /^[a-z0-9]{12,30}$/i.test(id) && ids.get(id) === 1 &&
      email && emails.get(email) === 1 && !transactions.has(email) && !isTransactionDeleted(deletions, email) &&
      (direction === "Paid" || direction === "Received") && typeof name === "string" && !!name.trim() &&
      typeof amount === "number" && Number.isFinite(amount) && amount > 0 &&
      typeof day === "number" && Number.isInteger(day) && day > 0 && day <= 2958465 &&
      !row.slice(6, 8).some(Boolean) && !row[9];
    const revision = createHash("sha256").update(JSON.stringify(row.slice(0, 14))).digest("hex");
    return [{ row: index + 7, revision, id: valid ? String(id) : "", name: String(name ?? ""),
      date: typeof day === "number" && day > 0 && day <= 2958465 ? new Date((day - 25569) * 86400000).toISOString().slice(0, 10) : "",
      direction: String(direction), amount: Math.round(Number(amount) * 100), memo: String(memo ?? ""),
      suggested: String(row[10] ?? ""), email }];
  }).sort((a,b) => b.date.localeCompare(a.date) || b.row - a.row);
  const charges = [...transactions].flatMap(([id, tx]) => {
    if (!tx || tx.summary.type !== "Charge" || tx.summary.amountMinor <= 0 || isTransactionDeleted(deletions, id)) return [];
    const { date, merchant, amountMinor, card } = tx.summary;
    return [{ id, date, merchant, amountMinor, card }];
  }).sort((a,b) => b.date.localeCompare(a.date));
  return { items, charges, categories: categories.flat().filter((v): v is string => typeof v === "string" && !!v.trim()) };
}
type Queue = ReturnType<typeof venmoQueue>;
export type VenmoQueue = Omit<Queue, "items"> & {
  items: (Queue["items"][number] & { remaining?: number })[];
};
