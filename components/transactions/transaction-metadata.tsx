"use client";

import { useDisplayPreferences } from "@/components/display-preferences";
import { transactionTimestamp } from "@/lib/transactions/timestamp";

export function TransactionCategory({ category, subcategory }: { category?: string; subcategory?: string }) {
  return <span>{category || "Uncategorized"}{subcategory && <> <span aria-hidden="true">›</span> {subcategory}</>}</span>;
}

export function TransactionTimestamp({ date, timeEt }: { date: string; timeEt?: string }) {
  const { zone, date: format, clock24 } = useDisplayPreferences();
  const { dateTime, label } = transactionTimestamp(date, timeEt, zone, format, clock24);
  return <time dateTime={dateTime}>{label}</time>;
}
