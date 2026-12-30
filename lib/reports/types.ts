export type ReportContribution = {
  key: string;
  date: string;
  timeEt?: string;
  transactionKey?: string;
  label: string;
  category?: string;
  subcategory?: string;
  card?: string;
  cardLabel?: string;
  type?: string;
  status?: string;
  amountMinor: number;
};

export type MonthComparison = {
  days: number;
  current: { month: string; rows: ReportContribution[]; total: number };
  prior: { month: string; rows: ReportContribution[]; total: number };
};

export type CardSubtotal = {
  key: string;
  label: string;
  amountMinor: number;
};

type ReportPeriod = {
  month: string;
  availableMonths: string[];
  currency: "USD";
  source: "fixture" | "sheets";
};

export type ReportUnavailableReason =
  | "configuration"
  | "sheets-api-disabled"
  | "sheets-reconnect"
  | "workbook-access"
  | "workbook-data"
  | "upstream";

export type MonthlyReport = ReportPeriod &
  (
    | {
        status: "ready" | "empty";
        previousSpending?: number;
        comparison?: MonthComparison;
        asOfDate: string | null;
        grossCardChargesMinor: number;
        netBudgetSpendingMinor: number;
        grossByCard: CardSubtotal[];
        contributions: {
          gross: ReportContribution[];
          net: ReportContribution[];
        };
      }
    | { status: "unavailable"; reason: ReportUnavailableReason }
  );

export function isReportMonth(value: string): boolean {
  return /^\d{4}-(0[1-9]|1[0-2])$/.test(value) && !value.startsWith("0000");
}
