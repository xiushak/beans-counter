import { createHash } from "node:crypto";
import { indexTransactionsById, parseTransactions, TRANSACTION_RANGE, type ParsedTransaction } from "../transactions/data";
import { directDebits } from "../transactions/checking";
import { chartToday } from "../charts/ranges";
import { readActivity, CASH_RANGES, shiftDay } from "./cash-flow";
import { canStartSubscription, withCheckingSuggestions } from "./checking-subscriptions";
import { readTransactionDeletions } from "../transactions/deletion-workbook";
import { isTransactionDeleted } from "../transactions/deletion";
import { readSheetValues, updateRow, WorkbookWriteError, type WorkbookReadAccess, type WorkbookTab } from "../workbook/sheets";
import type { SubscriptionChange } from "../workbook/schema";
import { dismissalReasons, isChoice, isSubscriptionTransactionId } from "./schedule";
import { manualTransaction, readManual } from "../transactions/manual-ledger";
import { isExtraId } from "../transactions/expense-id";
import { linkable } from "./eligibility";
import { paymentMatcher, serviceKey } from "./matching";
import { readSubscriptions } from "./data";

export const linkTab = { title: "Subscription Links", headers: ["Service", "Transaction ID", "Linked"], rowCount: 5001 };
export const expenseLinkTitle = "Expense Subscription Links";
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


function choice(id: string, { summary }: ParsedTransaction) {
  const { date, merchant, type, card, cardEnding, amountMinor, key, timeEt, status } = summary;
  return { id, date, merchant, type, card, ...(cardEnding && { cardEnding }), amountMinor, key, timeEt, status };
}

export function transactionChoices(rows: Parameters<typeof parseTransactions>[0], deleted: (id: string) => boolean, fixture = false) {
  return [...indexTransactionsById(parseTransactions(rows), fixture)].flatMap(([id, entry]) => {
    if (!entry || deleted(id)) return [];
    return [choice(id, entry)];
  }).sort((a, b) => b.date.localeCompare(a.date));
}

export function parseLinks([headers, ...rows]: unknown[][]) {
  if (!linkTab.headers.every((title, i) => headers?.[i] === title)) throw new Error("Invalid subscription headers");
  const seen = new Set<string>();
  return rows.flatMap(([name, id, linked], index) => {
    if ([name, id, linked].every(v => v == null || v === "")) return [];
    if (typeof name !== "string" || !name.trim() || !isSubscriptionTransactionId(id) || typeof linked !== "boolean")
      throw new Error("Invalid subscription link");
    const service = serviceKey(name);
    if (seen.has(service + ":" + id)) throw new Error("Duplicate subscription link");
    seen.add(service + ":" + id);
    return [{ service, id, linked, row: index + 2 }];
  });
}

export function schedulePostings<T extends { day: string; name: string; amount: number }>(
  rows: T[], debits: ReturnType<typeof transactionChoices>, match: ReturnType<typeof paymentMatcher>,
) {
  const key = (day: string, name: string, amount: number) => JSON.stringify([day, name, amount]);
  const names = new Map<string, string>();
  for (const t of debits) {
    const id = key(t.date, t.merchant, -t.amountMinor);
    const service = match(t) ?? "";
    names.set(id, names.has(id) && names.get(id) !== service ? "" : service);
  }
  return rows.map(row => {
    const service = names.get(key(row.day, row.name, row.amount));
    return service === undefined || service === serviceKey(row.name) ? row : { ...row, service };
  });
}

export function checkingChoices(rows: unknown[][], today: string) {
  const activity = readActivity(rows, today);
  if (activity.conflict) throw new Error("Conflicting checking references");
  const debits = directDebits(activity.entries);
  const seen = new Set<string>();
  const duplicates = new Set<string>();
  for (const { cells } of debits) {
    const id = String(cells[11]);
    if (seen.has(id)) duplicates.add(id);
    seen.add(id);
  }
  const transactions = debits.flatMap(entry => {
    const id = String(entry.cells[11]);
    return duplicates.has(id) ? [] : [choice(id, entry)];
  });
  const recent = readActivity(rows, today, shiftDay(today, -3), today);
  const posted = recent.entries.filter(row => row.status === "Posted")
    .map(({ day, name, amount }) => ({ day, name, amount }));
  return { transactions, posted, reconciliationUnavailable: recent.review, checkingUnavailable: !!duplicates.size };
}

async function checkingHistory(access: WorkbookReadAccess, today: string) {
  try {
    const [rows] = await readSheetValues(access, [CASH_RANGES[1]]);
    return checkingChoices(rows, today);
  } catch {
    // A missing optional ledger must not take down the card schedule.
    return { transactions: [], posted: [], checkingUnavailable: true, reconciliationUnavailable: true };
  }
}

export async function subscriptionState(access: WorkbookReadAccess, tabs: WorkbookTab[]) {
  const prepared = tabs.some(tab => tab.title === linkTab.title);
  const expenseSheet = tabs.find(tab => tab.title === expenseLinkTitle);
  const dismissalSheet = tabs.find(tab => tab.title === dismissalTab.title);
  const today = chartToday();
  const [values, [raw, ...extra], deletions, { transactions: debits, ...checking }, manual] = await Promise.all([
    readSheetValues(access, [...ranges, TRANSACTION_RANGE, "'Category Settings'!D25:D60"]),
    readSheetValues(access, [ranges[0],
      ...(prepared ? ["'Subscription Links'!A1:C5001"] : []),
      ...(dismissalSheet ? ["'Subscription Dismissals'!A1:B5001"] : []),
      ...(expenseSheet ? ["'Expense Subscription Links'!A1:C5001"] : []),
    ], "FORMULA"),
    readTransactionDeletions(access.token, tabs),
    checkingHistory(access, today), readManual(access, tabs),
  ]);
  const links = prepared ? extra[0] : undefined;
  const dismissed = dismissalSheet ? extra[prepared ? 1 : 0] : undefined;
  const schedule = readSubscriptions(values);
  const parsedLinks = parseLinks(links ?? [linkTab.headers]);
  const extraLinks = expenseSheet ? parseLinks(extra.at(-1)!) : [];
  if (expenseSheet && (parsedLinks.some(l => isExtraId(l.id)) || extraLinks.some(l => !isExtraId(l.id))))
    throw Error("Unexpected expense link table");
  parsedLinks.push(...extraLinks);
  const visible = debits.filter(t => !isTransactionDeleted(deletions, t.id));
  const manualChoices = [...manual.entries.values()].flatMap(({ entry }) =>
    entry.deleted ? [] : [choice("manual-" + entry.id, manualTransaction(entry))]);
  const transactions = transactionChoices(values[2], id => isTransactionDeleted(deletions, id))
    .concat(visible, manualChoices).sort((a, b) => b.date.localeCompare(a.date));
  const match = paymentMatcher({ transactions, links: parsedLinks });
  const posted = schedulePostings(checking.posted ?? [], debits, match);
  return {
    raw, expenseSheetId: expenseSheet?.sheetId,
    dismissalId: dismissalSheet?.sheetId,
    data: {
      bills: schedule.bills,
      detected: withCheckingSuggestions(schedule.detected, visible, parsedLinks, today),
      ...checking, posted,
      cards: [...new Set(values[3].flat().filter((value): value is string =>
        typeof value === "string" && !!value.trim() && !value.startsWith("#")))],
      dismissals: parseDismissals(dismissed ?? [dismissalTab.headers]),
      canDismiss: !!dismissalSheet,
      links: parsedLinks, transactions,
      revision: createHash("sha256").update(JSON.stringify([raw, parsedLinks, dismissed, values[1], values[3], transactions])).digest("hex"),
      prepared,
    },
  };
}

export type SubscriptionData = Omit<Awaited<ReturnType<typeof subscriptionState>>["data"], "posted" | "reconciliationUnavailable" | "checkingUnavailable"> & {
  posted?: import("./reconciliation").Entry[];
  reconciliationUnavailable?: boolean;
  checkingUnavailable?: boolean;
};

export function planSubscription({ raw, data, dismissalId, expenseSheetId }: { expenseSheetId?: number; dismissalId?: number; raw: unknown[][]; data: SubscriptionData },
  change: SubscriptionChange, scheduleId: number, linksId: number) {
  const { name, action } = change;
  const service = serviceKey(name);
  const conflict = new WorkbookWriteError("The schedule or transaction changed. Reload and try again.", 409);
  if (change.expectedRevision !== data.revision) throw conflict;
  const bills = data.bills.filter(b => serviceKey(b.name) === service);
  const links = data.links.filter(l => l.service === service);
  const detected = data.detected.some(d => serviceKey(d.name) === service);
  const audit: [string, string, string] = [name, "", JSON.stringify(change)];
  const destination = (id: string) => isExtraId(id) && expenseSheetId !== undefined ? expenseSheetId : linksId;
  function linkRequest(id: string, linked: boolean) {
    const transaction = data.transactions.find(t => t.id === id);
    if (!transaction || (change.action === "add" && !canStartSubscription(transaction))) throw conflict;
    if (linked) {
      const match = paymentMatcher(data)(transaction);
      if (!linkable(transaction) || bills.some(b => b.direction === "Money in") ||
          data.links.some(l => l.id === id && l.linked && l.service !== service) ||
          (match !== service && data.bills.some(b => serviceKey(b.name) === match))) {
        throw new WorkbookWriteError("Check the payment or unlink it from its current subscription first.", 409);
      }
    }
    const existing = links.find(l => l.id === id);
    const used = new Set(data.links.filter(l => destination(l.id) === destination(id)).map(l => l.row));
    let row = existing?.row ?? 2;
    while (!existing && used.has(row)) row++;
    if (row > linkTab.rowCount) throw new WorkbookWriteError("The subscription links tab is full.", 422);
    audit[1] = existing ? JSON.stringify(existing) : "";
    return updateRow(destination(id), row, 1, [name, id, linked]);
  }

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
    const match = paymentMatcher(data);
    const scheduled = new Set(data.bills.map(b => serviceKey(b.name)));
    const alias = data.transactions.some(t => serviceKey(t.merchant) === service && scheduled.has(match(t) ?? ""));
    if (bills.length || alias) throw new WorkbookWriteError("That name is already on the schedule.", 409);
    const key = Array.from({ length: 194 }, (_, i) => i).find(i =>
      (raw[i + 1] ?? []).every((cell, col) => cell == null || cell === "" ||
        (col === 7 && cell === false) || (col === 8 && String(cell).startsWith("="))));
    if (key === undefined) throw new WorkbookWriteError("No empty schedule row is available.", 422);
    const date = Date.parse(change.nextDate) / 86400000 + 25569;
    return { audit, requests: [updateRow(scheduleId, key + 7, 1, [
      name, change.direction, change.amount / 100, change.frequency, date, change.account, change.card, true,
    ]), ...(change.transactionId ? [linkRequest(change.transactionId, true)] : [])] };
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
      ...(detected || bills.length > 1 ? [] : links.map(l => updateRow(destination(l.id), l.row, 1, ["", "", ""]))),
    ] };
  }
  return { audit, requests: [linkRequest(change.transactionId, action === "link")] };
}
