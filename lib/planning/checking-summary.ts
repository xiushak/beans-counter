export const checkingAccount = "Wells Fargo checking";

const groups = {
  card: "Credit card payments",
  direct: "Direct checking expenses",
  venmo: "Venmo withdrawals",
  savings: "Savings and investment transfers",
  other: "Other withdrawals",
};

export function withdrawalKind(name: string): keyof typeof groups {
  if (/\bvenmo\b/i.test(name)) return "venmo";
  if (/\b(card (payment|payoff)|credit crd|cc payment|payment to (chase|discover|citi))\b/i.test(name) ||
      /\b(chase|discover|citi|credit card)\b.*\b(auto ?pay|e-payment)\b/i.test(name)) return "card";
  if (/\b(savings|brokerage|investments?)\b/i.test(name) && /\b(transfer|contribution)\b/i.test(name)) return "savings";
  if (/\btransfer\b|^withdrawal$/i.test(name)) return "other";
  return "direct";
}

export function isIncome(name: string) {
  return /\b(paycheck|payroll|salary|payday|bonus|income)\b/i.test(name) &&
      !/\b(transfer|venmo|refund|reimbursement)\b/i.test(name);
}

export function checkingSummary(events: readonly { name: string; amount: number; income?: boolean }[], spending?: number) {
  const totals = { card: 0, direct: 0, venmo: 0, savings: 0, other: 0 };
  let income = 0;
  for (const { name, amount, income: confirmed } of events) {
    if (amount < 0) totals[withdrawalKind(name)] -= amount;
    else if (confirmed || isIncome(name)) income += amount;
  }
  return {
    breakdown: (Object.keys(groups) as (keyof typeof groups)[]).map(key => ({ label: groups[key], value: totals[key] })),
    income: income || null,
    surplus: income && spending !== undefined ? income - spending : null,
  };
}
