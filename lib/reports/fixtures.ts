const SHEETS_UNIX_EPOCH = 25_569;
const MILLISECONDS_PER_DAY = 86_400_000;

function novemberDate(day: number): number {
  return Date.UTC(2026, 10, day) / MILLISECONDS_PER_DAY + SHEETS_UNIX_EPOCH;
}

function allocation(
  day: number,
  card: string,
  label: string,
  type: string,
  amount: number,
  status: string,
  category: string,
  id: string,
  contribution: number,
) {
  return [
    novemberDate(day), card, label, type, amount, status, category,
    "", "", id, "", "", contribution,
  ];
}

export const monthlyReportFixture = [
  [
    ["Date", "Time", "Card", "Ending", "Merchant", "Type", "Amount"],
    [novemberDate(26), "", "Sample Everyday Card", "1122", "Corner Bookshop", "Charge", 25],
    [novemberDate(26), "", "Sample Everyday Card", "1122", "Corner Bookshop", "Charge", 25],
    [novemberDate(22), "", "Sample Everyday Card", "1122", "Neighborhood Market", "Credit", -9],
    [novemberDate(18), "", "Sample Everyday Card", "1122", "Neighborhood Market", "Credit", -20],
    [novemberDate(15), "", "Sample Travel Card", "3344", "Weekend Cafe", "Charge", 50],
    [novemberDate(10), "", "Venmo", "", "Dinner Share", "Charge", 15],
    [novemberDate(6), "", "Sample Everyday Card", "1122", "Neighborhood Market", "Charge", 100],
  ],
  [
    [
      "Date", "Card", "Merchant", "Type", "Amount", "Status", "Category",
      "Subcategory", "Tags", "Transaction ID", "Monthly row URL", "Gmail URL", "Budget spending",
    ],
    allocation(26, "Sample Everyday Card", "Corner Bookshop", "Charge", 25, "Posted", "Shopping", "sample-7", 25),
    allocation(26, "Sample Everyday Card", "Corner Bookshop", "Charge", 25, "Posted", "Shopping", "sample-6", 25),
    allocation(22, "Sample Everyday Card", "Neighborhood Market", "Credit", -9, "Pending refund", "Groceries", "sample-5", 0),
    allocation(18, "Sample Everyday Card", "Neighborhood Market", "Credit", -20, "Confirmed", "Groceries", "sample-4", -20),
    allocation(15, "Sample Travel Card", "Weekend Cafe", "Charge", 50, "Unverified", "Dining", "sample-3", 50),
    allocation(10, "Venmo", "Dinner Share", "Charge", 15, "Venmo payment completed", "Dining", "sample-2", 15),
    allocation(6, "Sample Everyday Card", "Neighborhood Market", "Charge", 60, "Posted", "Groceries", "sample-1", 60),
    allocation(6, "Sample Everyday Card", "Neighborhood Market", "Charge", 40, "Posted", "Household", "sample-1", 40),
  ],
] as const;
