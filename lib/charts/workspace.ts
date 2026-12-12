import "server-only";

import { monthlyReportFixture } from "@/lib/reports/fixtures";
import { REPORT_RANGES } from "@/lib/reports/monthly";
import { getOwnerWorkbookSource } from "@/lib/reports/owner-source";
import { readReportRanges } from "@/lib/sheets/client";
import { buildChartDataset } from "./dataset";
import type { ChartDataset } from "./series";

export type ChartWorkspace = {
  source: "fixture" | "sheets";
  dataset: ChartDataset | null;
};

export async function getChartWorkspaceForOwner(): Promise<ChartWorkspace | null> {
  const source = await getOwnerWorkbookSource();
  if (source.kind === "signed-out") return null;
  const now = new Date();
  if (source.kind === "fixture") {
    return { source: "fixture", dataset: buildChartDataset(monthlyReportFixture, now, "fixture") };
  }
  if (source.kind === "sheets") {
    try {
      const result = await readReportRanges(REPORT_RANGES, source.accessToken);
      if (result.ok) return { source: "sheets", dataset: buildChartDataset(result.ranges, now, "sheets") };
    } catch {
      // A changed report range must not render partial chart totals.
    }
  }
  return { source: "sheets", dataset: null };
}
