import { settlementPageSize } from "../transactions/coverage";
import { isSubscriptionTransactionId, accounts, dismissalReasons, directions, frequencies, isChoice } from "../planning/schedule";
import type { ChartConfig } from "../charts/config";
import { chartBucketStarts } from "../charts/series";
import { chartToday, resolveChartRange } from "../charts/ranges";
import { isIsoDay, isMonth } from "../reports/date-filters";
import { type MerchantRule, MAX_RULE_SUBCATEGORY_LENGTH } from "../review/merchant-rules";
import { isDecision, type DecisionKind, type ReviewSnapshot } from "../review/queue";
import { isSheetErrorText } from "../sheets/cells";
import { isCategoryTransactionId, type CategorySelection } from "../transactions/category-overrides";
import { isCreditId, isReimbursementAmount, isReimbursementBalanceSnapshot, reimbursementSnapshot, validReimbursementAmounts, type ReimbursementEditPayload, type ReceiptClaim, type ReceiptShare } from "../transactions/reimbursement-data";
import type { TransactionDeletionSnapshot } from "../transactions/deletion";
import { MAX_CATEGORY_LENGTH } from "../transactions/types";

import { isBankId, isExpenseId } from "../transactions/expense-id";

const editTypes = ["transaction.manual.set", "transaction.months", "transaction.settle", "transaction.payment.set", "transaction.refund.set", "checking.reconcile", "transaction.memo.set", "venmo.resolve", "transaction.correct", "transaction.category.set", "transaction.reimbursement.set", "transaction.deletion.set", "review.decide", "merchant.rule.add", "merchant.rule.update", "merchant.rule.delete", "category.add", "subscription.change", "dashboard.save"] as const;
export const treatments = ["Spending", "Reimbursement", "Transfer", "Other receipt", "Already counted"] as const;
export type WorkbookEditType = typeof editTypes[number] | "transaction.split.set";

export type CorrectionField = "memo" | "category" | "subcategory" | "tags";
type CorrectionValues = Partial<Record<CorrectionField, string>>;
export type SubscriptionChange = { name: string; expectedRevision: string } & (
  | { action: "add"; direction: typeof directions[number]; amount: number; frequency: typeof frequencies[number];
      nextDate: string; account: typeof accounts[number]; card: string; transactionId?: string }
  | { action: "dismiss"; reason: typeof dismissalReasons[number] }
  | { action: "restore" }
  | { action: "delete"; key: number }
  | { action: "link" | "unlink"; transactionId: string }
);
export type ManualEntry = {
  refund?: true;
  id: string; date: string; merchant: string; cents: number; category: string; subcategory: string;
  memo: string; tags: string; account: string; deleted: boolean; revision: string;
};

type WorkbookAction =
  | { type: "transaction.manual.set"; payload: { entry: ManualEntry; confirmDuplicate: boolean } }
  | {type:"transaction.months";payload:import("../transactions/month-settlement").MonthEdit}
  | {type:"transaction.settle";payload:{items:import("../transactions/payment").Settlement[]}}
  | { type: "transaction.payment.set"; payload: import("../transactions/payment").PaymentEdit }
  | { type: "transaction.refund.set"; payload: import("../transactions/refund-edit").RefundEdit }
  | { type: "checking.reconcile"; payload: { balance: number; day: string; expected: number | null; asOf: string | null } }
  | { type: "transaction.memo.set"; payload: { id: string; key: string; expected: string; revision: string; memo: string } }
  | { type: "venmo.resolve"; payload: { id: string; revision: string; treatment: typeof treatments[number]; category: string; subcategory?: string; charge: string } }
  | { type: "subscription.change"; payload: SubscriptionChange }
  | { type: "transaction.correct"; payload: {
      sheet: string; recordId: string; identity: string; changes: CorrectionValues; expected: CorrectionValues;
    } }
  | { type: "transaction.category.set"; payload: CategorySelection & { transactionId: string; expectedRevision: string } }
  | { type: "transaction.reimbursement.set"; payload: ReimbursementEditPayload }
  | { type: "transaction.deletion.set"; payload: {
      transactionId: string; expectedRevision: string;
    } & ({ deleted: true; expected: TransactionDeletionSnapshot } | { deleted: false }) }
  | { type: "review.decide"; payload: {
      transactionId: string;
      expected: ReviewSnapshot;
      expectedLatestOperationId?: string;
      decision: DecisionKind;
      note: string;
    } }
  | { type: "category.add"; payload: { name: string; parent: string } }
  | { type: "merchant.rule.update"; payload: { expected: MerchantRule; replacement: Omit<MerchantRule, "row"> } }
  | { type: "merchant.rule.delete"; payload: { expected: MerchantRule } }
  | { type: "merchant.rule.add"; payload: { merchant: string; category: string; subcategory: string } }
  | { type: "transaction.split.set"; payload: import("../transactions/splits").SplitEdit }
  | { type: "dashboard.save"; payload: { expectedRevision: string; charts: ChartConfig[] } };

export type WorkbookEdit = WorkbookAction & { requestId: string };
export type EditReceipt = { id: string; revision?: string };

export function isUuid(value: unknown): value is string {
  return typeof value === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(value);
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function permittedKeys(value: Record<string, unknown>, keys: readonly string[]) {
  return Object.keys(value).every(key => keys.includes(key));
}

function limitedText(value: unknown, max: number): value is string {
  return typeof value === "string" && value.length <= max && !value.includes("\u0000");
}

export function parseChartConfigs(value: unknown): ChartConfig[] | null {
  if (!Array.isArray(value) || value.length > 8) return null;
  const charts: ChartConfig[] = [];
  const ids = new Set<string>();

  for (const chart of value) {
    if (!isObject(chart) || !permittedKeys(chart, ["id", "title", "metric", "period", "start", "end", "kind", "category", "card", "cards", "showTotal", "showSelectedTotal", "relative"])) return null;
    const { id, title, metric, period, start, end, kind, category, card, cards, showTotal, showSelectedTotal, relative } = chart;
    if (!isUuid(id) || ids.has(id) || !limitedText(title, 80) || !title.trim() ||
        (metric !== "gross" && metric !== "net") ||
        (period !== "day" && period !== "week" && period !== "month" && period !== "year") ||
        !isIsoDay(start) || !isIsoDay(end) || start > end ||
        (kind !== undefined && kind !== "bar" && kind !== "line" && kind !== "combo") ||
        (category !== undefined && (metric !== "net" || !limitedText(category, MAX_CATEGORY_LENGTH))) ||
        (card !== undefined && (!limitedText(card, 300) || !card.trim()))) return null;

    if (cards !== undefined && (card !== undefined || (cards !== "all" &&
        (!Array.isArray(cards) || cards.length > 100 ||
          cards.some((value) => !limitedText(value, 300) || !value.trim()) || new Set(cards).size !== cards.length)))) return null;
    if ((showTotal !== undefined && typeof showTotal !== "boolean") ||
        (showSelectedTotal !== undefined && typeof showSelectedTotal !== "boolean")) return null;
    let parsedRelative: ChartConfig["relative"];
    if (relative !== undefined) {
      if (!isObject(relative) || !permittedKeys(relative, ["count", "unit"])) return null;
      const { count, unit } = relative;
      if (typeof count !== "number" || !Number.isInteger(count) || count < 1 || count > 10_000 ||
          (unit !== "day" && unit !== "week" && unit !== "month" && unit !== "year")) return null;
      parsedRelative = { count, unit };
    }

    ids.add(id);
    charts.push({
      id, title: title.trim(), metric, period, start, end,
      ...(kind === undefined ? {} : { kind }),
      ...(typeof category === "string" && category.trim() ? { category: category.trim() } : {}),
      ...(card === undefined ? {} : { card }),
      ...(cards === undefined ? {} : { cards: cards as "all" | string[] }),
      ...(showTotal === undefined ? {} : { showTotal }),
      ...(showSelectedTotal === undefined ? {} : { showSelectedTotal }),
      ...(parsedRelative === undefined ? {} : { relative: parsedRelative }),
    });
  }

  return charts;
}

const correctionFields = ["memo", "category", "subcategory", "tags"] as const;
const correctionFieldLengths = { memo: 1000, category: MAX_CATEGORY_LENGTH, subcategory: 250, tags: 250 };

function parseCorrectionValues(value: unknown): CorrectionValues | null {
  if (!isObject(value) || !permittedKeys(value, correctionFields)) return null;
  const parsed: CorrectionValues = {};
  for (const field of correctionFields) {
    if (!Object.hasOwn(value, field)) continue;
    const fieldValue = value[field];
    if (!limitedText(fieldValue, correctionFieldLengths[field])) return null;
    parsed[field] = fieldValue;
  }
  return Object.keys(parsed).length ? parsed : null;
}

function parseRuleFields(payload: Record<string, unknown>) {
  if (!permittedKeys(payload, ["merchant", "category", "subcategory"])) return null;
  const { merchant, category, subcategory } = payload;
  if (!limitedText(merchant, 300) || !merchant.trim() || /[\r\n]/.test(merchant) ||
      !limitedText(category, MAX_CATEGORY_LENGTH) || !category.trim() || !limitedText(subcategory, MAX_RULE_SUBCATEGORY_LENGTH)) return null;
  return { merchant: merchant.trim(), category, subcategory };
}

export function parseManualEntry(value: unknown): ManualEntry | null {
  if (!isObject(value) || !permittedKeys(value, [
    "id", "date", "merchant", "cents", "category", "subcategory", "memo", "tags", "account", "deleted", "revision", "refund",
  ])) return null;
  if (value.refund !== undefined && value.refund !== true) return null;
  const { id, date, merchant, cents, category, subcategory, memo, tags, account, deleted, revision } = value;
  const valid = (v: unknown, size: number): v is string =>
    limitedText(v, size) && !isSheetErrorText(v) && !v.trimStart().startsWith("=");
  if (!isUuid(id) || !isIsoDay(date) || typeof cents !== "number" || !Number.isSafeInteger(cents) ||
      cents <= 0 || cents >= 1e12 || !valid(merchant, 300) || !merchant.trim() ||
      !valid(category, MAX_CATEGORY_LENGTH) || !category.trim() || !valid(subcategory, MAX_CATEGORY_LENGTH) ||
      !valid(memo, 1000) || !valid(tags, 250) || !valid(account, 150) || !account.trim() ||
      typeof deleted !== "boolean" || !(isUuid(revision) || (revision === "" && !deleted))) return null;
  return { ...(value.refund ? { refund: true as const } : {}), id, date, merchant, cents, category, subcategory, memo, tags, account, deleted, revision };
}

export function parseWorkbookEdit(value: unknown): WorkbookEdit | null {
  if (!isObject(value) || !permittedKeys(value, ["requestId", "type", "payload"])) return null;
  const { requestId, type, payload } = value;
  if (!isUuid(requestId) || (type !== "transaction.split.set" && !editTypes.some((candidate) => candidate === type)) || !isObject(payload)) return null;
  switch (type) {
    case "transaction.manual.set": {
      const entry = parseManualEntry(payload.entry);
      if (!permittedKeys(payload, ["entry", "confirmDuplicate"]) || !entry || entry.date > chartToday() ||
          typeof payload.confirmDuplicate !== "boolean") return null;
      return { type, requestId, payload: { entry, confirmDuplicate: payload.confirmDuplicate } };
    }
    case "transaction.months": {
      const {revision,months,skipTips,undo}=payload;
      if(typeof revision!=="string" || !/^[a-f0-9]{64}$/.test(revision))return null;
      if(isUuid(undo) && permittedKeys(payload,["revision","undo"]))return {type,requestId,payload:{revision,undo}};
      if(!permittedKeys(payload,["revision","months","skipTips"]) || typeof skipTips!=="boolean" ||
        !Array.isArray(months) || !months.length || months.length>120 || new Set(months).size!==months.length ||
        months.some(m=>typeof m!=="string" || !isMonth(m)))return null;
      return {type,requestId,payload:{revision,months,skipTips}};
    }
    case "transaction.settle": {
      const {items}=payload;
      if(!permittedKeys(payload,["items"]) || !Array.isArray(items) || !items.length || items.length>settlementPageSize ||
        items.some(x=>!isObject(x) || !permittedKeys(x,["id","revision"]) || !isCategoryTransactionId(x.id) ||
          typeof x.revision!=="string" || !/^[a-f0-9]{64}$/.test(x.revision)) ||
        new Set(items.map(x=>x.id)).size!==items.length)return null;
      return {type,requestId,payload:{items}};
    }
    case "transaction.payment.set": {
      const {id,revision,cents,status}=payload;
      if(!permittedKeys(payload,["id","revision","cents","status"]) || !isCategoryTransactionId(id) ||
        typeof revision!=="string" || !/^[a-f0-9]{64}$/.test(revision) || typeof cents!=="number" ||
        !Number.isSafeInteger(cents) || cents<=0 || cents>=1e12 ||
        (status!=="Estimated" && status!=="Settled" && status!=="Receipt verified" && status!=="Automatic")) return null;
      return {requestId,type,payload:{id,revision,cents,status}};
    }
    case "transaction.refund.set": {
      const { id, refund, purchase, revision } = payload;
      if (!permittedKeys(payload, ["id", "refund", "purchase", "revision"]) || !isExpenseId(id) ||
          !isExpenseId(refund) || !(purchase === "" || isExpenseId(purchase)) ||
          typeof revision !== "string" || !/^[a-f0-9]{64}$/.test(revision)) return null;
      return { requestId, type, payload: { id, refund, purchase, revision } };
    }
    case "checking.reconcile": {
      const { balance, day, expected, asOf } = payload;
      const cents = (n: unknown): n is number => typeof n === "number" && Number.isSafeInteger(n) && Math.abs(n) < 1e12;
      if (!permittedKeys(payload, ["balance", "day", "expected", "asOf"]) || !cents(balance) ||
          (expected !== null && !cents(expected)) || typeof day !== "string" || !isIsoDay(day) ||
          day < "2000-01-01" || day > chartToday() ||
          (asOf !== null && (typeof asOf !== "string" || !isIsoDay(asOf) || (asOf <= chartToday() && day < asOf)))) return null;
      return { requestId, type, payload: { balance, day, expected, asOf } };
    }
    case "venmo.resolve": {
      const { id, revision, treatment, category, charge, subcategory = "" } = payload;
      if (!permittedKeys(payload, ["id","revision","treatment","category","subcategory","charge"]) ||
          typeof id !== "string" || !/^[a-z0-9]{12,30}$/i.test(id) ||
          typeof revision !== "string" || !/^[a-f0-9]{64}$/.test(revision) || !isChoice(treatments, treatment) ||
          !limitedText(subcategory, MAX_RULE_SUBCATEGORY_LENGTH) || (treatment !== "Spending" && subcategory !== "") ||
          !limitedText(category, MAX_CATEGORY_LENGTH) || (treatment === "Spending" ? !category.trim() : category !== "") ||
          (treatment === "Reimbursement" ? !isCategoryTransactionId(charge) : charge !== "") || typeof charge !== "string") return null;
      return { requestId, type, payload: { id, revision, treatment, category, charge, ...(subcategory ? { subcategory } : {}) } };
    }
    case "transaction.memo.set": {
      const { id, key, expected, revision, memo } = payload;
      if (!permittedKeys(payload, ["id", "key", "expected", "revision", "memo"]) || typeof id !== "string" ||
          !(isCategoryTransactionId(id) || /^bank-[A-Za-z0-9_-]{43}$/.test(id)) ||
          typeof key !== "string" || !/^[A-Za-z0-9_-]{43}$/.test(key) || !(revision === "" || isUuid(revision)) ||
          !limitedText(expected, 1000) || !limitedText(memo, 1000) || isSheetErrorText(memo)) return null;
      return { requestId, type, payload: { id, key, expected, revision, memo } };
    }
    case "transaction.correct": {
      if (!permittedKeys(payload, ["sheet", "recordId", "identity", "changes", "expected"])) return null;
      const { sheet, recordId, identity } = payload;
      const changes = parseCorrectionValues(payload.changes);
      const expected = parseCorrectionValues(payload.expected);
      if (!isMonth(sheet) || !isUuid(recordId) || typeof identity !== "string" || !/^[a-zA-Z0-9_-]{43}$/.test(identity) || !changes || !expected ||
          Object.keys(changes).join() !== Object.keys(expected).join() || Object.values(changes).some(isSheetErrorText)) return null;
      return { requestId, type, payload: { sheet, recordId, identity, changes, expected } };
    }
    case "transaction.category.set": {
      if (!permittedKeys(payload, ["transactionId", "category", "subcategory", "expectedRevision"])) return null;
      const { transactionId, category, subcategory, expectedRevision } = payload;
      if (!(isCategoryTransactionId(transactionId) || isBankId(transactionId)) || !(expectedRevision === "" || isUuid(expectedRevision)) ||
          !limitedText(category, MAX_CATEGORY_LENGTH) || !limitedText(subcategory, MAX_RULE_SUBCATEGORY_LENGTH) ||
          (category === "" && (subcategory !== "" || expectedRevision === "")) ||
          (category !== "" && (!category.trim() || isSheetErrorText(category))) || isSheetErrorText(subcategory)) return null;
      return { requestId, type, payload: { transactionId, category, subcategory, expectedRevision } };
    }
    case "transaction.reimbursement.set": {
      if (!permittedKeys(payload, ["transactionId", "expectedMinor", "receivedMinor", "expectedRevision", "expectedBalance", "expectedLinkedBalance", "creditId", "deleted", "allocation", "allocations", "previous"])) return null;
      if (payload.deleted !== undefined && (payload.deleted !== true || payload.expectedMinor !== null)) return null;
      const { creditId, allocation, allocations, previous } = payload;
      let links: { allocations: ReceiptClaim[]; previous: ReceiptShare[] } | undefined;
      if (allocations !== undefined || previous !== undefined) {
        if (creditId !== undefined || allocation !== undefined || !Array.isArray(allocations) ||
            !Array.isArray(previous) || !isReimbursementAmount(payload.receivedMinor)) return null;
        const validShare = (s: unknown): s is ReceiptShare & Record<string, unknown> => isObject(s) && isCreditId(s.creditId) &&
          s.creditId !== payload.transactionId && isReimbursementAmount(s.cents) && s.cents > 0;
        if (!previous.every(s => validShare(s) && permittedKeys(s, ["creditId", "cents"])) ||
            new Set(previous.map(s => s.creditId)).size !== previous.length) return null;
        const claims: ReceiptClaim[] = [];
        const ids = new Set<string>();
        let remaining = payload.receivedMinor;
        for (const item of allocations) {
          if (!isObject(item) || !validShare(item) || !permittedKeys(item, ["creditId", "cents", "available", "total"]) ||
              !isReimbursementAmount(item.available) || !isReimbursementAmount(item.total) ||
              item.cents > item.available || item.available > item.total ||
              ids.has(item.creditId) || item.cents > remaining) return null;
          ids.add(item.creditId);
          remaining -= item.cents;
          claims.push({ creditId: item.creditId, cents: item.cents, available: item.available, total: item.total });
        }
        links = { allocations: claims, previous: previous.map(({ creditId, cents }) => ({ creditId, cents })) };
      }
      if (allocation !== undefined && (!creditId || !isObject(allocation) ||
          !permittedKeys(allocation, ["cents", "available", "total"]) ||
          !isReimbursementAmount(allocation.cents) || !isReimbursementAmount(allocation.available) ||
          !isReimbursementAmount(allocation.total) || !isReimbursementAmount(payload.receivedMinor) ||
          allocation.cents < 1 || allocation.cents > payload.receivedMinor ||
          allocation.cents > allocation.available || allocation.available > allocation.total)) return null;
      if (creditId !== undefined && creditId !== null &&
          (!isCreditId(creditId) || creditId === payload.transactionId ||
           payload.expectedMinor === null || !payload.receivedMinor)) return null;
      const { transactionId, expectedMinor, receivedMinor, expectedRevision, expectedBalance, expectedLinkedBalance } = payload;
      if (!isExpenseId(transactionId) || !(expectedRevision === "" || isUuid(expectedRevision)) ||
          !isReimbursementAmount(receivedMinor) || (expectedMinor !== null && !isReimbursementAmount(expectedMinor)) ||
          !validReimbursementAmounts(expectedMinor, receivedMinor) || !isReimbursementBalanceSnapshot(expectedBalance) ||
          (expectedLinkedBalance !== null && !isReimbursementBalanceSnapshot(expectedLinkedBalance))) return null;
      return { requestId, type, payload: {
        transactionId, expectedMinor, receivedMinor, expectedRevision, ...(payload.deleted ? { deleted: true } : {}), ...(creditId !== undefined ? { creditId } : {}),
        ...links,
        ...(allocation ? { allocation: allocation as NonNullable<ReimbursementEditPayload["allocation"]> } : {}),
        expectedBalance: reimbursementSnapshot(expectedBalance, expectedBalance.originalMinor),
        expectedLinkedBalance: expectedLinkedBalance && reimbursementSnapshot(expectedLinkedBalance, expectedLinkedBalance.originalMinor),
      } };
    }
    case "transaction.deletion.set": {
      if (!permittedKeys(payload, ["transactionId", "deleted", "expectedRevision", "expected"])) return null;
      const { transactionId, deleted, expectedRevision, expected } = payload;
      if (!(isCategoryTransactionId(transactionId) || isBankId(transactionId)) || typeof deleted !== "boolean" ||
          !(isUuid(expectedRevision) || (expectedRevision === "" && deleted))) return null;
      if (!deleted) {
        return Object.hasOwn(payload, "expected") ? null : { requestId, type, payload: { transactionId, deleted, expectedRevision } };
      }
      if (!isObject(expected) || !permittedKeys(expected, ["date", "merchant", "amountMinor"])) return null;
      const { date, merchant, amountMinor } = expected;
      if (!isIsoDay(date) || !limitedText(merchant, 4096) || !merchant.trim() || isSheetErrorText(merchant) ||
          typeof amountMinor !== "number" || !Number.isSafeInteger(amountMinor)) return null;
      return { requestId, type, payload: { transactionId, deleted, expectedRevision, expected: { date, merchant, amountMinor } } };
    }
    case "category.add": {
      if (!permittedKeys(payload, ["name", "parent"])) return null;
      const { name, parent } = payload;
      if (!limitedText(parent, MAX_CATEGORY_LENGTH) || !limitedText(name, parent ? MAX_RULE_SUBCATEGORY_LENGTH : MAX_CATEGORY_LENGTH) ||
          !name.trim() || /[\r\n]/.test(name) || isSheetErrorText(name)) return null;
      return { requestId, type, payload: { name: name.trim(), parent } };
    }
    case "merchant.rule.update":
    case "merchant.rule.delete": {
      const original = payload.expected;
      if (!isObject(original) || !permittedKeys(original, ["row", "merchant", "category", "subcategory", "enabled"])) return null;
      const { row, merchant, category, subcategory, enabled } = original;
      if (typeof row !== "number" || !Number.isInteger(row) || row < 7 || row > 206 ||
          !limitedText(merchant, 4096) || !merchant.trim() || !limitedText(category, 4096) ||
          !limitedText(subcategory, 4096) || typeof enabled !== "boolean") return null;
      const expected = { row, merchant, category, subcategory, enabled };
      if (type === "merchant.rule.delete") {
        return permittedKeys(payload, ["expected"]) ? { requestId, type, payload: { expected } } : null;
      }
      if (!permittedKeys(payload, ["expected", "replacement"]) || !isObject(payload.replacement)) return null;
      const { enabled: apply, ...fields } = payload.replacement;
      const rule = parseRuleFields(fields);
      if (!rule || typeof apply !== "boolean") return null;
      return { requestId, type, payload: { expected, replacement: { ...rule, enabled: apply } } };
    }
    case "merchant.rule.add": {
      const rule = parseRuleFields(payload);
      return rule ? { requestId, type, payload: rule } : null;
    }
    case "subscription.change": {
      const { name, expectedRevision, action, direction, amount, frequency, nextDate, account, card, key, transactionId } = payload;
      const base = ["name", "expectedRevision", "action"];
      if (!limitedText(name, 300) || !name.trim() || isSheetErrorText(name.trim()) ||
          typeof expectedRevision !== "string" || !/^[a-f0-9]{64}$/.test(expectedRevision)) return null;
      const common = { name: name.trim(), expectedRevision };
      if (action === "dismiss" && permittedKeys(payload, [...base, "reason"]) && isChoice(dismissalReasons, payload.reason))
        return { requestId, type, payload: { ...common, action, reason: payload.reason } };
      if (action === "restore" && permittedKeys(payload, base))
        return { requestId, type, payload: { ...common, action } };
      if (action === "delete" && permittedKeys(payload, [...base, "key"]) &&
          typeof key === "number" && Number.isInteger(key) && key >= 0 && key < 194)
        return { requestId, type, payload: { ...common, action, key } };
      if ((action === "link" || action === "unlink") && permittedKeys(payload, [...base, "transactionId"]) &&
          isSubscriptionTransactionId(transactionId)) return { requestId, type, payload: { ...common, action, transactionId } };
      if (action !== "add" || !permittedKeys(payload, [...base, "direction", "amount", "frequency", "nextDate", "account", "card", "transactionId"]) ||
          (transactionId !== undefined && (!isSubscriptionTransactionId(transactionId) || direction !== "Money out")) ||
          common.name.startsWith("=") || !isChoice(directions, direction) || !isChoice(frequencies, frequency) || !isChoice(accounts, account) ||
          typeof amount !== "number" || !Number.isSafeInteger(amount) || amount <= 0 || amount > 1e12 ||
          !limitedText(card, 250) || card.trim().startsWith("=") || isSheetErrorText(card.trim()) || (account === "Card" ? !card.trim() : card !== "") ||
          typeof nextDate !== "string" || !isIsoDay(nextDate) || nextDate < "1900-01-01") return null;
      return { requestId, type, payload: { ...common, action, direction, amount, frequency, nextDate, account, card,
        ...(transactionId ? { transactionId } : {}) } };
    }
    case "transaction.split.set": {
      const { id, revision, parts } = payload;
      if (!permittedKeys(payload, ["id", "revision", "parts"]) || !isExpenseId(id) ||
          typeof revision !== "string" || !/^[a-f0-9]{64}$/.test(revision) ||
          !Array.isArray(parts) || parts.length === 1 || parts.length > 200) return null;
      const allocations = [];
      for (const part of parts) {
        if (!isObject(part) || !permittedKeys(part, ["category","subcategory","tag","cents"])) return null;
        const { category, subcategory, tag, cents } = part;
        if (!limitedText(category, MAX_CATEGORY_LENGTH) || !category.trim() || !limitedText(tag, 250) ||
            !limitedText(subcategory, MAX_RULE_SUBCATEGORY_LENGTH) || typeof cents !== "number" ||
            !Number.isSafeInteger(cents) || !cents || Math.abs(cents) >= 1e14 ||
            [category, subcategory, tag].some(v => v.startsWith("=") || isSheetErrorText(v))) return null;
        allocations.push({ category, subcategory, tag, cents });
      }
      return { requestId, type, payload: { id, revision, parts: allocations } };
    }
    case "dashboard.save": {
      if (!permittedKeys(payload, ["expectedRevision", "charts"])) return null;
      const { expectedRevision } = payload;
      const charts = parseChartConfigs(payload.charts);
      // Apply the bucket limit at save time so older layouts can still be opened and repaired.
      if (!(expectedRevision === "" || isUuid(expectedRevision)) || !charts || charts.some((chart) => {
        const range = resolveChartRange(chart, chartToday());
        return !range || !chartBucketStarts({ ...chart, ...range });
      })) return null;
      return { requestId, type, payload: { expectedRevision, charts } };
    }
    case "review.decide": {
      if (!permittedKeys(payload, ["transactionId", "expected", "expectedLatestOperationId", "decision", "note"])) return null;
      const { transactionId, expected, expectedLatestOperationId, decision, note } = payload;
      if (typeof transactionId !== "string" || !/^[A-Za-z0-9_-]{8,128}$/.test(transactionId) ||
          (Object.hasOwn(payload, "expectedLatestOperationId") && typeof expectedLatestOperationId !== "string") ||
          !limitedText(note, 500) || (decision === "edit" && !note.trim()) ||
          !isDecision(decision) ||
          !isObject(expected) || !permittedKeys(expected, ["dateSerial", "merchant", "amountMinor", "alertStatus", "reason"])) return null;
      const { dateSerial, merchant, amountMinor, alertStatus, reason } = expected;
      if (typeof dateSerial !== "number" || !Number.isInteger(dateSerial) || dateSerial < 1 || dateSerial > 2958465 ||
          typeof amountMinor !== "number" || !Number.isSafeInteger(amountMinor) ||
          !limitedText(merchant, 300) || !merchant.trim() ||
          !limitedText(alertStatus, 160) || !limitedText(reason, 160) || !reason.trim()) return null;
      return { requestId, type, payload: {
        transactionId, expected: { dateSerial, merchant, amountMinor, alertStatus, reason },
        // Preserve the audit digest for legacy requests that only need their existing receipt.
        ...(typeof expectedLatestOperationId === "string" ? { expectedLatestOperationId } : {}), decision, note,
      } };
    }
    default:
      return null;
  }
}
