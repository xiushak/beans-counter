import { serviceKey } from "./matching";

export type Entry = { service?: string; day: string; name: string; amount: number };
export function payroll(row: Entry) {
  return row.amount > 0 && /\b(paycheck|payroll|salary|payday)\b/i.test(row.name) &&
    !/\b(transfer|venmo|refund|reimbursement)\b/i.test(row.name);
}

function matches(a: Entry, b: Entry) {
  if (Math.abs(Date.parse(a.day) - Date.parse(b.day)) > 3 * 86400000) return false;
  return (payroll(a) && payroll(b)) ||
    (a.amount === b.amount && serviceKey(a.name) === (b.service ?? serviceKey(b.name)));
}

// Match across the whole window before slicing by month. A posting can retire
// only one occurrence. Ambiguous candidates stay visible for review.
export function reconcile<P extends Entry, A extends Entry>(plans: P[], actuals: A[]) {
  const replaced = new Map<P, A>();
  const claims = new Map<A, number>();
  let ambiguous = false;
  const byDay = new Map<string, A[]>();
  for (const row of actuals) {
    const list = byDay.get(row.day) ?? [];
    list.push(row);
    byDay.set(row.day, list);
  }
  for (const plan of plans) {
    const candidates: A[] = [];
    for (let offset = -3; offset <= 3; offset++) {
      const day = new Date(Date.parse(plan.day) + offset * 86400000).toISOString().slice(0, 10);
      for (const row of byDay.get(day) ?? []) if (matches(plan, row)) candidates.push(row);
    }
    if (candidates.length === 1) replaced.set(plan, candidates[0]);
    if (candidates.length > 1) ambiguous = true;
    for (const row of candidates) {
      const count = (claims.get(row) ?? 0) + 1;
      claims.set(row, count);
      if (count > 1) ambiguous = true;
    }
  }
  for (const [plan, row] of replaced) {
    if (claims.get(row) !== 1) replaced.delete(plan);
  }
  return { replaced, ambiguous };
}
