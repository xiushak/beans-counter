import { TRANSACTION_HEADER } from "./data";

function novemberDate(day: number): number {
  return Date.UTC(2026, 10, day) / 86_400_000 + 25_569;
}

export const transactionFixture = [
  TRANSACTION_HEADER,
  [novemberDate(26), 0.58, "Sample Everyday Card", "1122", "Corner Bookshop", "Charge", 25, "Posted", "Shopping", "Books", "weekend", "sample-7", "", "", "", "A book for the train"],
  [novemberDate(26), 0.59, "Sample Everyday Card", "1122", "Corner Bookshop", "Charge", 25, "Posted", "Shopping", "Books", "", "sample-6", "", "", "", "A separate purchase"],
  [novemberDate(22), 0.52, "Sample Everyday Card", "1122", "Neighborhood Market", "Credit", -9, "Pending refund", "Groceries", "", "refund", "sample-5", "", "", "", "Return is still pending"],
  [novemberDate(18), 0.33, "Sample Everyday Card", "1122", "Neighborhood Market", "Credit", -20, "Confirmed", "Groceries", "", "refund", "sample-4"],
  [novemberDate(15), 0.75, "Sample Travel Card", "3344", "Weekend Cafe", "Charge", 50, "Unverified", "Dining", "Cafe", "weekend", "sample-3"],
  [novemberDate(10), "", "Venmo", "", "Dinner Share", "Charge", 15, "Venmo payment completed", "Dining", "Shared meals", "", "sample-2"],
  [novemberDate(6), 0.66, "Sample Everyday Card", "1122", "Neighborhood Market", "Charge", 100, "Posted", "Groceries", "", "", "sample-1", "", "", "", "Split between groceries and household supplies"],
] as const;
