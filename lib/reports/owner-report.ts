import "server-only";

import { getOwnerSession, getOwnerSheetsAccessToken } from "@/lib/auth/session";
import { usesLiveSheets } from "@/lib/auth/sheets-grant";
import { loadMonthlyReport } from "@/lib/reports/monthly";
import { isReportMonth, type MonthlyReport } from "@/lib/reports/types";

type OwnerReportResult =
  | { kind: "signed-out" }
  | { kind: "invalid-month" }
  | { kind: "sheets-authorization-required" }
  | { kind: "report"; report: MonthlyReport; canReconnectSheets: boolean };

export async function getMonthlyReportForOwner(
  month: string | string[] | undefined,
): Promise<OwnerReportResult> {
  const owner = await getOwnerSession();
  if (!owner) return { kind: "signed-out" };
  if (month !== undefined && (typeof month !== "string" || !isReportMonth(month))) {
    return { kind: "invalid-month" };
  }

  const canReconnectSheets = usesLiveSheets();
  const accessToken = canReconnectSheets ? await getOwnerSheetsAccessToken(owner) : undefined;
  if (canReconnectSheets && !accessToken) return { kind: "sheets-authorization-required" };

  const report = await loadMonthlyReport(month, accessToken);
  return { kind: "report", report, canReconnectSheets };
}
