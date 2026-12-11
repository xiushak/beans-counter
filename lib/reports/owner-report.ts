import "server-only";

import { getOwnerSession } from "@/lib/auth/session";
import { loadMonthlyReport } from "@/lib/reports/monthly";
import { isReportMonth, type MonthlyReport } from "@/lib/reports/types";

type OwnerReportResult =
  | { kind: "signed-out" }
  | { kind: "invalid-month" }
  | { kind: "report"; report: MonthlyReport };

export async function getMonthlyReportForOwner(
  month: string | string[] | undefined,
): Promise<OwnerReportResult> {
  if (!(await getOwnerSession())) return { kind: "signed-out" };
  if (month !== undefined && (typeof month !== "string" || !isReportMonth(month))) {
    return { kind: "invalid-month" };
  }

  const report = await loadMonthlyReport(month);
  return { kind: "report", report };
}
