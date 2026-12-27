import type { ReportContribution } from "../reports/types";
import { withdrawalKind } from "./checking-summary";
import { nextOccurrence } from "./recurrence";
import type { Entry } from "./reconciliation";

// This is a reserve scenario, never a posted payment or a statement balance.
// A generic card payment or multiple cards at one issuer make attribution unsafe.
export function cardReserves(charges: ReportContribution[], history: Entry[], plans: Entry[], today: string, end: string) {
  const issuer = (name: string) => name.match(/\b(chase|discover|citi|wells fargo|amex|capital one)\b/i)?.[1].toLowerCase();
  const payment = (row: Entry) => row.amount < 0 && withdrawalKind(row.name) === "card";
  const scheduled = plans.filter(payment);
  const payments = history.filter(payment).sort((a, b) => b.day.localeCompare(a.day));
  const cards = new Set(charges.map(row => row.cardLabel).filter(Boolean));
  return [...cards].flatMap(label => {
    const bank = issuer(label!);
    if (!bank || [...cards].filter(other => issuer(other!) === bank).length !== 1) return [];
    const last = payments.find(row => issuer(row.name) === bank);
    if (!last || scheduled.some(row => !issuer(row.name) || issuer(row.name) === bank) ||
        payments.some(row => !issuer(row.name) && row.day >= last.day)) return [];
    const day = nextOccurrence(last.day, "Monthly", today === last.day ?
      new Date(Date.parse(today) + 86400000).toISOString().slice(0, 10) : today);
    if (!day || day > end || Date.parse(today) - Date.parse(last.day) > 31 * 86400000) return [];
    const amount = charges.filter(row => row.cardLabel === label && row.date > last.day && row.date <= today)
      .reduce((sum, row) => sum + row.amountMinor, 0);
    return amount > 0 ? [{ day, amount: -amount, name: label + " · possible payment", status: "Estimated" as const }] : [];
  });
}
