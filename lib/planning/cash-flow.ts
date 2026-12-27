import { dateFromIso } from "../charts/series";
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
type Movement = { reference?: string; day: string; name: string; amount: number; status: "Estimated" | "Posted" | "Available pending" };
type Point = { day: string; balance: number };
const DAY = 86_400_000;

export function shiftDay(day: string, offset: number) {
  return new Date(Date.parse(day) + offset * DAY).toISOString().slice(0, 10);
}

function gap(a: string, b: string) {
  return (Date.parse(a) - Date.parse(b)) / DAY;
}

// Match the workbook's MAP cadence, including month-end clamping without drift.
function dueOn(day: string, start: string, frequency: string) {
  if (day < start) return false;
  if (frequency === "Once") return day === start;
  if (frequency === "Weekly" || frequency === "Every 2 weeks") {
    return gap(day, start) % (frequency === "Weekly" ? 7 : 14) === 0;
  }
  const due = dateFromIso(start);
  const current = dateFromIso(day);
  const months = 12 * (current.getUTCFullYear() - due.getUTCFullYear()) + current.getUTCMonth() - due.getUTCMonth();
  const end = new Date(Date.UTC(current.getUTCFullYear(), current.getUTCMonth() + 1, 0));
  const period = frequency === "Monthly" ? 1 : frequency === "Quarterly" ? 3 : 12;
  return months % period === 0 && current.getUTCDate() === Math.min(due.getUTCDate(), end.getUTCDate());
}

function payroll(row: Movement) {
  return row.amount > 0 && /\b(paycheck|payroll|salary|payday)\b/i.test(row.name);
}

function matches(a: Movement, b: Movement) {
  if (Math.sign(a.amount) !== Math.sign(b.amount) || Math.abs(gap(a.day, b.day)) > 3) return false;
  if (/^(account transfer|venmo transfer|reimbursement|deposit)$/i.test(a.name) && a.amount !== b.amount) return false;
  return a.name.toLowerCase() === b.name.toLowerCase() || (payroll(a) && payroll(b));
}

export function readActivity(rows: Rows, today: string, start?: string, end?: string) {
  const entries: Movement[] = [];
  const identities = new Map<string, Movement>();
  let review = false;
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
        if (prior.amount !== amount || prior.day !== day || prior.status !== status || prior.name !== name) review = true;
        continue;
      }
      identities.set(entry.reference, entry);
    }
    if (/\breview\b/i.test(notes) || /^(deposit|withdrawal)$/i.test(name)) review = true;
    entries.push(entry);
  }
  return { entries, review };
}

function sum(rows: Movement[], sign: number) {
  return rows.reduce((n, row) => n + Math.max(0, sign * row.amount), 0);
}

function publicMovement({ day, name, amount, status }: Movement) {
  return { day, name, amount, status };
}

function postedTotals(rows: Movement[], monthStart: string, review: boolean) {
  const events = rows.filter(row => row.status === "Posted" && row.day >= monthStart)
    .map(publicMovement).sort((a, b) => a.day.localeCompare(b.day));
  return { events, incoming: sum(events, 1), outgoing: sum(events, -1), review };
}

export function historicalCashFlow(activity: Rows, month: string, today: string) {
  const monthStart = month + "-01";
  const end = shiftDay(shiftDay(monthStart, 31).slice(0, 8) + "01", -1);
  const { entries, review } = readActivity(activity, today, monthStart, end);
  return { monthStart, through: end, actual: postedTotals(entries, monthStart, review), forecast: null };
}

export function buildCashFlow([sheet, activity, schedule]: readonly Rows[], today: string) {
  if (sheet[0]?.[0] !== "Opening balance" || sheet[0]?.[3] !== "Balance as of") throw Error("Unexpected balance headers");
  const opening = money(sheet[1]?.[1]);
  const asOf = date(sheet[1]?.[4]);
  const monthStart = today.slice(0, 8) + "01";
  const nextMonth = shiftDay(monthStart, 31).slice(0, 8) + "01";
  const days = Array.from({ length: gap(nextMonth, today) }, (_, i) => shiftDay(today, i));
  const forecast = new Map(dataRows(sheet.slice(3), FORECAST_HEADERS)
    .filter(row => row[0]).map(row => [date(row[0]), row]));
  const { entries, review } = readActivity(activity, today, shiftDay(monthStart, -3), shiftDay(nextMonth, -1));
  const plans = entries.filter(row => row.status === "Estimated");
  let needsReview = review;
  for (const bill of readSchedule(schedule)) {
    if (!bill.included || bill.cashAccount !== "Checking") continue;
    if (!bill.nextDate || !bill.amount || bill.amount < 0 || !isChoice(frequencies, bill.frequency) ||
        !isChoice(directions, bill.direction)) {
      needsReview = true;
      continue;
    }
    for (const day of days) {
      if (dueOn(day, bill.nextDate, bill.frequency)) {
        plans.push({ day, name: bill.name, amount: bill.direction === "Money in" ? bill.amount : -bill.amount, status: "Estimated" });
      }
    }
  }

  // Reconcile first, even when the actual is already reflected in the opening balance.
  const actuals = entries.filter(row => row.status === "Posted");
  const actual = postedTotals(actuals, monthStart, review);
  const recorded = actual.events;
  for (const early of entries.filter(row => row.status === "Available pending")) {
    if (!actuals.some(row => row.status === "Posted" && row.amount === early.amount && matches(row, early))) actuals.push(early);
  }
  const replaced = new Set<Movement>();
  for (const actual of actuals) {
    const candidates = plans.filter(plan => matches(plan, actual));
    if (!candidates.length) continue;
    if (candidates.length !== 1 || actuals.filter(row => matches(candidates[0], row)).length !== 1) {
      needsReview = true;
      continue;
    }
    replaced.add(candidates[0]);
  }

  const reliable = opening !== null && asOf !== null && [0, 1].includes(gap(today, asOf));
  const points: Point[] = [];
  const events: Movement[] = [];
  let balance = opening ?? 0;
  let mismatch = false;
  for (const day of days) {
    const planned = plans.filter(row => row.day === day);
    const pending = entries.filter(row => row.day === day && row.status === "Available pending");
    const base = [...planned, ...pending];
    const posted = actuals.filter(row => row.day === day && (!reliable || !asOf || day > asOf));
    const remaining = planned.filter(row => !replaced.has(row));
    events.push(...posted.map(publicMovement), ...remaining);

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
    balance += change + sum(posted, 1) - sum(posted, -1);
    if (!Number.isSafeInteger(balance)) throw Error("Invalid projected balance");
    if (reliable) points.push({ day, balance });
  }

  // The balance anchor already includes earlier postings. Monthly totals still need them.
  const pendingMonth = actuals.filter(row => row.status === "Available pending" && row.day >= monthStart);
  const monthly = [...recorded, ...pendingMonth.map(publicMovement), ...plans.filter(plan => !replaced.has(plan)).map(publicMovement)]
    .sort((a, b) => a.day.localeCompare(b.day));
  const payday = events.find(row => row.status === "Estimated" && payroll(row))?.day;
  const series = needsReview || mismatch || !events.length ? [] : points;
  const minimum = (rows: Point[]) => rows.reduce<Point | null>((low, p) => !low || p.balance < low.balance ? p : low, null);
  const start = { day: today, balance: opening ?? 0 };
  const lows = series.length ? [start, ...series] : [];
  return {
    monthStart, actual, today, end: days.at(-1)!, opening, asOf, reliable, needsReview, mismatch, series, events: monthly, payday,
    low: minimum(lows), beforePay: payday ? minimum(lows.filter(p => p === start || p.day < payday)) : null,
    incoming: sum(monthly, 1), outgoing: sum(monthly, -1),
  };
}

export type ForecastData = ReturnType<typeof buildCashFlow>;
export type CashFlow = {
  monthStart: string;
  through: string;
  actual: ForecastData["actual"];
  forecast: ForecastData | null;
};
