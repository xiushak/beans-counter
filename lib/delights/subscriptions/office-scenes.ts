import { suggestedFrequency } from "../../planning/schedule";
import type { SubscriptionData } from "../../planning/subscriptions";
import type { EditReceipt, SubscriptionChange } from "../../workbook/schema";
import type { Scene } from "../dialogue";

type Bill = SubscriptionData["bills"][number];
type Entry = SubscriptionData["transactions"][number];
type ScheduleContext = { daysAway?: number | null; sameDayCount?: number; longStanding?: boolean };

const calendar = { paydayDays: 7, yearlyDays: 30, minMonthDays: 27, maxMonthDays: 32 };

export function scheduleScene(bill: Pick<Bill, "direction" | "amount" | "frequency">,
  { daysAway, sameDayCount = 0, longStanding }: ScheduleContext = {}): Scene {
  const upcoming = daysAway != null && daysAway >= 0;
  if (bill.direction === "Money in") return upcoming && daysAway <= calendar.paydayDays ? "payday" : "ledger";
  if (bill.direction !== "Money out") return "ledger";
  const frequency = suggestedFrequency(bill.frequency);
  if (upcoming && sameDayCount > 1) return "busyDate";
  if (upcoming && frequency === "Yearly" && daysAway <= calendar.yearlyDays) return "annualSoon";
  if (bill.amount === null) return "variableBill";
  if (longStanding && bill.amount > 0) return "oldFriend";
  if (frequency === "Monthly") return "monthlyBill";
  if (frequency === "Yearly") return "yearlyBill";
  return "ledger";
}

// History is newest first. Avoid inferring a change from averages, aliases,
// mixed cards, credits, irregular purchases, or a single isolated outlier.
export function historyScene(bills: Pick<Bill, "name" | "direction" | "frequency" | "amount" | "card">[],
  name: string, linked: Pick<Entry, "merchant" | "type" | "card" | "amountMinor" | "date">[]): Scene {
  const matching = bills.filter(b => b.name === name);
  const bill = matching[0];
  if (matching.length !== 1 || bill.direction !== "Money out" || bill.frequency !== "Monthly" ||
    !bill.card || !bill.amount || linked.length < 3) return "archives";

  const [latest, previous, earlier] = linked;
  if (latest.amountMinor <= previous.amountMinor || previous.amountMinor !== earlier.amountMinor ||
    latest.merchant !== name || latest.amountMinor !== bill.amount) return "archives";

  const comparable = linked.slice(0, 3).every((charge, i) => {
    if (charge.type !== "Charge" || charge.amountMinor <= 0 ||
      charge.card !== bill.card || charge.merchant !== name) return false;
    if (i === 0) return true;
    const days = (Date.parse(linked[i - 1].date) - Date.parse(charge.date)) / 86_400_000;
    return days >= calendar.minMonthDays && days <= calendar.maxMonthDays;
  });
  return comparable ? "moreBeans" : "archives";
}

export function receiptScene(receipt: EditReceipt | undefined, requestId: string,
  action: SubscriptionChange["action"], detected: boolean) {
  if (!requestId || receipt?.id !== requestId) return;
  if (action === "add") return detected ? "confirmedCharge" : "addedEntry";
  if (action === "unlink") return "unlinkedCharge";
}
