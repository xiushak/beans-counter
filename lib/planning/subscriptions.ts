import { createHash } from "node:crypto";
import { indexTransactionsById, parseTransactions, TRANSACTION_RANGE } from "../transactions/data";
import { isCategoryTransactionId } from "../transactions/category-overrides";
import { readTransactionDeletions } from "../transactions/deletion-workbook";
import { isTransactionDeleted } from "../transactions/deletion";
import { readSheetValues, updateRow, WorkbookWriteError, type WorkbookReadAccess, type WorkbookTab } from "../workbook/sheets";
import type { SubscriptionChange } from "../workbook/schema";
import { dismissalReasons, isChoice } from "./schedule";
import { serviceKey } from "./matching";
import { readSubscriptions } from "./data";

export const linkTab = { title: "Subscription Links", headers: ["Service", "Transaction ID", "Linked"], rowCount: 5001 };
export const dismissalTab = { title: "Subscription Dismissals", headers: ["Service", "Reason"], rowCount: 5001 };

export function parseDismissals([headers, ...rows]: unknown[][]) {
  if (!dismissalTab.headers.every((title, i) => headers?.[i] === title)) throw new Error("Invalid dismissal headers");
  const seen = new Set<string>();
  return rows.flatMap(([name, reason], index) => {
    if ([name, reason].every(cell => cell == null || cell === "")) return [];
    if (typeof name !== "string" || !name.trim() || !isChoice(dismissalReasons, reason))
      throw new Error("Invalid subscription dismissal");
    const service = serviceKey(name);
    if (seen.has(service)) throw new Error("Duplicate subscription dismissal");
    seen.add(service);
    return [{ service, name, reason, row: index + 2 }];
  });
}

const ranges = ["'Bills & Subscriptions'!A6:J200", "'Bills & Subscriptions'!L6:V200"];


export function transactionChoices(rows: Parameters<typeof parseTransactions>[0], deleted: (id: string) => boolean, fixture = false) {
  return [...indexTransactionsById(parseTransactions(rows), fixture)].flatMap(([id, entry]) => {
    if (!entry || deleted(id)) return [];
    const { date, merchant, type, card, amountMinor, key, timeEt, status } = entry.summary;
    return [{ id, date, merchant, type, card, amountMinor, key, timeEt, status }];
  }).sort((a, b) => b.date.localeCompare(a.date));
}

export function parseLinks([headers, ...rows]: unknown[][]) {
  if (!linkTab.headers.every((title, i) => headers?.[i] === title)) throw new Error("Invalid subscription headers");
  const seen = new Set<string>();
  return rows.flatMap(([name, id, linked], index) => {
    if (name == null && id == null && linked == null) return [];
    if (typeof name !== "string" || !name.trim() || !isCategoryTransactionId(id) || typeof linked !== "boolean")
      throw new Error("Invalid subscription link");
    const service = serviceKey(name);
    if (seen.has(service + ":" + id)) throw new Error("Duplicate subscription link");
    seen.add(service + ":" + id);
    return [{ service, id, linked, row: index + 2 }];
  });
}

export async function subscriptionState(access: WorkbookReadAccess, tabs: WorkbookTab[]) {
  const prepared = tabs.some(tab => tab.title === linkTab.title);
  const dismissalSheet = tabs.find(tab => tab.title === dismissalTab.title);
  const [values, [raw, ...extra], deletions] = await Promise.all([
    readSheetValues(access, [...ranges, TRANSACTION_RANGE, "'Category Settings'!D25:D60"]),
    readSheetValues(access, [ranges[0],
      ...(prepared ? ["'Subscription Links'!A1:C5001"] : []),
      ...(dismissalSheet ? ["'Subscription Dismissals'!A1:B5001"] : []),
    ], "FORMULA"),
    readTransactionDeletions(access.token, tabs),
  ]);
  const links = prepared ? extra[0] : undefined;
  const dismissed = dismissalSheet ? extra[prepared ? 1 : 0] : undefined;
  return {
    raw,
    dismissalId: dismissalSheet?.sheetId,
    data: {
      ...readSubscriptions(values),
      cards: [...new Set(values[3].flat().filter((value): value is string =>
        typeof value === "string" && !!value.trim() && !value.startsWith("#")))],
      dismissals: parseDismissals(dismissed ?? [dismissalTab.headers]),
      canDismiss: !!dismissalSheet,
      links: parseLinks(links ?? [linkTab.headers]),
      transactions: transactionChoices(values[2], id => isTransactionDeleted(deletions, id)),
      revision: createHash("sha256").update(JSON.stringify([raw, links, dismissed, values[1], values[3]])).digest("hex"),
      prepared,
    },
  };
}

export type SubscriptionData = Awaited<ReturnType<typeof subscriptionState>>["data"] & { posted?: import("./reconciliation").Entry[]; reconciliationUnavailable?: boolean };

export function planSubscription({ raw, data, dismissalId }: { dismissalId?: number; raw: unknown[][]; data: SubscriptionData },
  change: SubscriptionChange, scheduleId: number, linksId: number) {
  const { name, action } = change;
  const service = serviceKey(name);
  const conflict = new WorkbookWriteError("The schedule or transaction changed. Reload and try again.", 409);
  if (change.expectedRevision !== data.revision) throw conflict;
  const bills = data.bills.filter(b => serviceKey(b.name) === service);
  const links = data.links.filter(l => l.service === service);
  const detected = data.detected.some(d => serviceKey(d.name) === service);
  const audit: [string, string, string] = [name, "", JSON.stringify(change)];
  if (action === "dismiss" || action === "restore") {
    if (dismissalId === undefined) throw new WorkbookWriteError("Prepare edit tabs in Settings first.", 422);
    const existing = data.dismissals.find(d => d.service === service);
    if (action === "restore") {
      if (!existing) throw conflict;
      audit[1] = JSON.stringify(existing);
      return { audit, requests: [updateRow(dismissalId, existing.row, 1, ["", ""])] };
    }
    if (existing || bills.length || !detected) throw conflict;
    const used = new Set(data.dismissals.map(d => d.row));
    let row = 2;
    while (used.has(row)) row++;
    if (row > dismissalTab.rowCount) throw new WorkbookWriteError("The dismissals tab is full.", 422);
    return { audit, requests: [updateRow(dismissalId, row, 1, [name, change.reason])] };
  }
  if (action === "add") {
    if (change.account === "Card" && !data.cards.includes(change.card)) {
      throw new WorkbookWriteError("Select a card from Category Settings.", 422);
    }
    if (bills.length) throw new WorkbookWriteError("That name is already on the schedule.", 409);
    const key = Array.from({ length: 194 }, (_, i) => i).find(i =>
      (raw[i + 1] ?? []).every((cell, col) => cell == null || cell === "" ||
        (col === 7 && cell === false) || (col === 8 && String(cell).startsWith("="))));
    if (key === undefined) throw new WorkbookWriteError("No empty schedule row is available.", 422);
    const date = Date.parse(change.nextDate) / 86400000 + 25569;
    return { audit, requests: [updateRow(scheduleId, key + 7, 1, [
      name, change.direction, change.amount / 100, change.frequency, date, change.account, change.card, true,
    ])] };
  }
  if (!bills.length && !detected) throw conflict;
  if (action === "delete") {
    if (!bills.some(b => b.key === change.key)) throw conflict;
    const original = raw[change.key + 1];
    if (!original || original.some((cell, i) => i !== 8 && String(cell).startsWith("=")))
      throw new WorkbookWriteError("This row contains formulas. Edit it in Sheets.", 422);
    audit[1] = JSON.stringify(original);
    return { audit, requests: [
      updateRow(scheduleId, change.key + 7, 1, ["", "", "", "", "", "", "", false]),
      updateRow(scheduleId, change.key + 7, 10, [""]),
      ...(String(original[8]).startsWith("=") ? [] : [updateRow(scheduleId, change.key + 7, 9, [""])]),
      ...(detected || bills.length > 1 ? [] : links.map(l => updateRow(linksId, l.row, 1, ["", "", ""]))),
    ] };
  }
  if (!data.transactions.some(t => t.id === change.transactionId)) throw conflict;
  const existing = links.find(l => l.id === change.transactionId);
  const used = new Set(data.links.map(l => l.row));
  let row = existing?.row ?? 2;
  while (!existing && used.has(row)) row++;
  if (row > linkTab.rowCount) throw new WorkbookWriteError("The subscription links tab is full.", 422);
  audit[1] = existing ? JSON.stringify(existing) : "";
  return { audit, requests: [updateRow(linksId, row, 1, [name, change.transactionId, action === "link"])] };
}
