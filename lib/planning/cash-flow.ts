import { payroll, reconcile } from "./reconciliation";
import { nextOccurrence } from "./recurrence";
import { dataRows, date, money, readSchedule, text } from "./data";
import { directions, frequencies, isChoice } from "./schedule";

export const CASH_RANGES = [
  "'Checking Cash Flow'!A3:E66",
  "'Checking Cash Flow'!H6:L50006",
  "'Bills & Subscriptions'!A6:J200",
] as const;
export const ACTIVITY_HEADERS = ["Date", "Description", "Signed amount", "Status", "Notes / source"];
export const FORECAST_HEADERS = ["Date", "Money in", "Money out", "Net change", "Projected balance"];

type Rows = readonly (readonly unknown[])[];
type Movement = { income?: boolean; reference?: string; day: string; name: string; amount: number; status: "Estimated" | "Posted" | "Available pending" };
type Point = { day: string; balance: number };
const DAY = 86_400_000;

export function shiftDay(day: string, offset: number) {
  return new Date(Date.parse(day) + offset * DAY).toISOString().slice(0, 10);
}


export function readActivity(rows: Rows, today: string, start?: string, end?: string) {
  const entries: Movement[] = [];
  const identities = new Map<string, Movement>();
  let review = false;
  let conflict = false;
  for (const row of dataRows(rows, ACTIVITY_HEADERS)) {
    if (row[3] === "Canceled" || row.every(value => value == null || value === "")) continue;
    const day = date(row[0]);
    if (day && ((start && day < start) || (end && day > end))) continue;
    const name = text(row[1]);
    const amount = money(row[2]);
    const notes = text(row[4]);
    if (!day || !name || !amount || (row[3] !== "Posted" && row[3] !== "Planned")) {
      review = true;
      continue;
    }
    const status = row[3] === "Posted" ? "Posted" : notes.startsWith("Available pending |") ? "Available pending" : "Estimated";
    if (status === "Estimated" && day < today) continue;
    if (status !== "Estimated" && day > today) {
      review = true;
      continue;
    }
    const entry: Movement = { day, name, amount, status };
    if (amount > 0 && /(?:^|\|)\s*income\s*(?:\||$)/i.test(notes) && !/transfer|reimbursement|refund|venmo/i.test(name)) entry.income = true;
    // Multiple movements in one bank summary share a Gmail URL. Prefer the item reference.
    const id = notes.match(/\bConfirmation ([\w-]+) \|/i)?.[1] ?? notes.match(/#all\/([a-f\d]{12,32})$/i)?.[1];
    if (id) {
      entry.reference = id.toLowerCase();
      const prior = identities.get(entry.reference);
      if (prior) {
        if (prior.amount === amount && prior.name === name && prior.status !== status &&
            (prior.status === "Posted" || status === "Posted")) {
          if (status === "Posted") Object.assign(prior, entry);
          continue;
        }
        if (prior.amount !== amount || prior.day !== day || prior.status !== status || prior.name !== name) conflict = review = true;
        continue;
      }
      identities.set(entry.reference, entry);
    }
    if (/\breview\b/i.test(notes) || (!entry.income && /^(deposit|withdrawal)$/i.test(name))) review = true;
    entries.push(entry);
  }
  return { entries, review, conflict };
}

function sum(rows: Movement[], sign: number) {
  return rows.reduce((n, row) => n + Math.max(0, sign * row.amount), 0);
}

function publicMovement({ day, name, amount, status, income }: Movement) {
  return { day, name, amount, status, ...(income ? { income } : {}) };
}

function postedTotals(rows: Movement[], monthStart: string, review: boolean) {
  const events = rows.filter(row => row.status === "Posted" && row.day >= monthStart)
    .map(publicMovement).sort((a, b) => a.day.localeCompare(b.day));
  return { events, incoming: sum(events, 1), outgoing: sum(events, -1), review };
}

export function historicalCashFlow(activity: Rows, month: string, today: string) {
  const monthStart = month + "-01";
  const end = shiftDay(shiftDay(monthStart, 31).slice(0, 8) + "01", -1);
  const { entries, review, conflict } = readActivity(activity, today, monthStart, end);
  return { monthStart, through: end, actual: postedTotals(conflict ? [] : entries, monthStart, review), forecast: null };
}

function expandSchedule(schedule: Rows, plans: Movement[], monthStart: string, today: string, end: string) {
  const laterIncome: Movement[] = [];
  const pastPlans: Movement[] = [];
  let invalid = false;
  for (const bill of readSchedule(schedule)) {
    if (!bill.included || bill.cashAccount !== "Checking") continue;
    if (!bill.nextDate || !bill.amount || bill.amount < 0 || !isChoice(frequencies, bill.frequency) ||
        !isChoice(directions, bill.direction)) {
      invalid = true;
      continue;
    }
    const incoming = bill.direction === "Money in";
    let day = nextOccurrence(bill.nextDate, bill.frequency, monthStart);
    while (day) {
      const event: Movement = { day, name: bill.name, amount: incoming ? bill.amount : -bill.amount, status: "Estimated" };
      if (day > end) {
        if (incoming) laterIncome.push(event);
        break;
      }
      if (day < today) pastPlans.push(event);
      else plans.push(event);
      day = nextOccurrence(bill.nextDate, bill.frequency, shiftDay(day, 1));
    }
  }

  return { pastPlans, laterIncome, invalid };
}

function byDay(rows: Movement[]) {
  const groups = new Map<string, Movement[]>();
  for (const row of rows) {
    const group = groups.get(row.day) ?? [];
    group.push(row);
    groups.set(row.day, group);
  }
  return groups;
}

function balanceLedger(actuals: Movement[], opening: number | null, asOf: string | null) {
  // B4 is the closing balance on E4. Apply subsequent postings once, even
  // across month boundaries. Keep pending movements outside the ledger.
  if (opening === null || !asOf) return { calculated: null, ledger: [] };
  let calculated = opening;
  const ledger = actuals.filter(row => row.status === "Posted" && row.day > asOf)
    .sort((a, b) => a.day.localeCompare(b.day))
    .map(row => {
      calculated += row.amount;
      if (!Number.isSafeInteger(calculated)) throw Error("Invalid checking balance");
      return { ...publicMovement(row), balance: calculated };
    });
  return { calculated, ledger };
}

export function buildCashFlow([sheet, activity, schedule]: readonly Rows[], today: string,
  applyLinks: (posted: Movement[]) => Movement[] = rows => rows) {
  if (sheet[0]?.[0] !== "Opening balance" || sheet[0]?.[3] !== "Balance as of") throw Error("Unexpected balance headers");
  const opening = money(sheet[1]?.[1]);
  const asOf = date(sheet[1]?.[4]);
  const monthStart = today.slice(0, 8) + "01";
  const nextMonth = shiftDay(monthStart, 31).slice(0, 8) + "01";
  const end = shiftDay(today, 29);
  const days = Array.from({ length: 30 }, (_, i) => shiftDay(today, i));
  const forecast = new Map(dataRows(sheet.slice(3), FORECAST_HEADERS)
    .filter(row => row[0]).map(row => [date(row[0]), row]));
  const reliable = opening !== null && asOf !== null && asOf <= today;
  const windowStart = shiftDay(monthStart, -3);
  const from = reliable && asOf < windowStart ? asOf : windowStart;
  const { entries, review, conflict } = readActivity(activity, today, from, end);
  const historyStart = shiftDay(today, -31);
  const history = from <= historyStart ? entries : readActivity(activity, today, historyStart, today).entries;
  const paymentHistory = history.filter(row => row.status === "Posted" && row.amount < 0 && row.day >= historyStart).map(publicMovement);
  const plans = entries.filter(row => row.status === "Estimated");
  const { pastPlans, laterIncome, invalid } = expandSchedule(schedule, plans, monthStart, today, end);
  let needsReview = review || invalid;

  // Reconcile first, even when the actual is already reflected in the opening balance.
  const actuals = entries.filter(row => row.status === "Posted");
  const actual = postedTotals(conflict ? [] : actuals, monthStart, review);
  const recorded = actual.events;
  const pendingRows = entries.filter(row => row.status === "Available pending");
  const cleared = reconcile(pendingRows, actuals);
  const pendingOpen = pendingRows.filter(row => !cleared.replaced.has(row));
  // An old pending alert cannot prove receipt. Keep the plan and flag the gap.
  const stalePending = pendingOpen.filter(row => row.day < today);
  const pendingNow = pendingOpen.filter(row => row.day === today);
  const reconciliation = reconcile([...pastPlans, ...plans, ...laterIncome], [...applyLinks(actuals), ...pendingNow]);
  const { replaced } = reconciliation;
  needsReview ||= conflict || cleared.ambiguous || reconciliation.ambiguous || stalePending.length > 0;
  const matches = Array.from(replaced, ([plan, row]) => ({ plan: publicMovement(plan), actual: publicMovement(row) }));

  const { calculated, ledger } = balanceLedger(actuals, reliable && !conflict ? opening : null, asOf);
  const plannedByDay = byDay(plans);
  const pendingByDay = byDay(pendingRows);
  const points: Point[] = [];
  const events: Movement[] = [];
  let balance = calculated ?? 0;
  let mismatch = false;
  for (const day of days) {
    const planned = plannedByDay.get(day) ?? [];
    const pending = pendingByDay.get(day) ?? [];
    const base = [...planned, ...pending];
    const pendingToday = day === today ? pendingNow : [];
    const remaining = planned.filter(row => !replaced.has(row));
    events.push(...pendingToday.map(publicMovement), ...remaining);

    // The sheet starts the day AFTER E4. Its daily totals include all Planned rows
    // but no Posted rows. Replace only the reconciled portions of those totals.
    const row = forecast.get(day);
    let change = sum(remaining, 1) - sum(remaining, -1);
    if (row && reliable) {
      const incoming = money(row[1]);
      const outgoing = money(row[2]);
      if (incoming !== sum(base, 1) || outgoing !== sum(base, -1)) mismatch = true;
      else change = incoming - outgoing - [...pending, ...planned.filter(p => replaced.has(p))]
        .reduce((total, p) => total + p.amount, 0);
    }
    balance += change + sum(pendingToday, 1) - sum(pendingToday, -1);
    if (!Number.isSafeInteger(balance)) throw Error("Invalid projected balance");
    if (reliable) points.push({ day, balance });
  }

  // The balance anchor already includes earlier postings. Monthly totals still need them.
  const monthly = [...recorded, ...pendingNow.map(publicMovement), ...plans.filter(plan => !replaced.has(plan)).map(publicMovement)]
    .sort((a, b) => a.day.localeCompare(b.day));
  const missing = pastPlans.filter(plan => !replaced.has(plan));
  const unmatchedIncome = missing.filter(plan => plan.amount > 0);
  const missingBills = missing.filter(plan => plan.amount < 0);
  const nextIncome = laterIncome.filter(plan => !replaced.has(plan)).sort((a, b) => a.day.localeCompare(b.day));
  const paycheck = events.find(row => row.status === "Estimated" && payroll(row)) ?? nextIncome.find(payroll);
  const payday = paycheck?.day;
  const series = needsReview || mismatch || (!events.length && !ledger.length) ? [] : points;
  const minimum = (rows: Point[]) => rows.reduce<Point | null>((low, p) => !low || p.balance < low.balance ? p : low, null);
  const start = { day: today, balance: calculated ?? 0 };
  const lows = series.length ? [start, ...series] : [];
  return {
    monthStart, actual, today, end, paymentHistory, conflict, matches, stalePending: stalePending.map(publicMovement), missingBills, opening, asOf, calculated, ledger, reliable, needsReview, mismatch, series, events: monthly, payday, paycheck, nextIncome, unmatchedIncome,
    low: minimum(lows), beforePay: payday && payday <= end ? minimum(lows.filter(p => p === start || p.day < payday)) : null,
    incoming: sum(monthly.filter(row => row.day < nextMonth), 1), outgoing: sum(monthly.filter(row => row.day < nextMonth), -1),
  };
}

export type ForecastData = ReturnType<typeof buildCashFlow>;
export type CashFlow = {
  monthStart: string;
  through: string;
  actual: ForecastData["actual"];
  forecast: ForecastData | null;
};
