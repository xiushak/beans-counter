import "server-only";

import { isUuid, parseChartConfigs } from "@/lib/workbook/schema";
import { getWorkbookWriteAccess } from "@/lib/workbook/access";
import { monthlyReportFixture } from "@/lib/reports/fixtures";
import { REPORT_RANGES } from "@/lib/reports/monthly";
import { readDeletionAwareReportRanges } from "@/lib/transactions/deletion-workbook";
import { getOwnerWorkbookSource } from "@/lib/reports/owner-source";
import { readReportRanges } from "@/lib/sheets/client";
import type { ChartConfig } from "./config";
import { buildChartDataset } from "./dataset";
import type { ChartDataset } from "./series";
import { chartToday } from "./ranges";

const CONFIG_RANGE = "'Dashboard Config'!A1:B2";

type SavedLayout = { revision: string; charts: ChartConfig[] };

export type ChartWorkspace = {
  today: string;
  source: "fixture" | "sheets";
  dataset: ChartDataset | null;
  layout: SavedLayout | null;
  canSave: boolean;
};

async function readLayout(accessToken: string): Promise<SavedLayout | null> {
  try {
    const result = await readReportRanges([CONFIG_RANGE], accessToken);
    if (!result.ok) return null;
    const [rows] = result.ranges;
    if (rows?.[0]?.[0] !== "Revision" || rows[0][1] !== "Charts") return null;

    const revision = rows[1]?.[0] ?? "";
    const config = rows[1]?.[1] ?? "";
    if (!(revision === "" || isUuid(revision)) || typeof config !== "string") return null;
    if (!revision) return config === "" ? { revision, charts: [] } : null;

    const charts = parseChartConfigs(JSON.parse(config));
    return charts ? { revision, charts } : null;
  } catch {
    return null;
  }
}

export async function getChartWorkspaceForOwner(): Promise<ChartWorkspace | null> {
  const source = await getOwnerWorkbookSource();
  if (source.kind === "signed-out") return null;
  const now = new Date();
  const today = chartToday(now);
  if (source.kind === "fixture") {
    return {
      today,
      source: "fixture",
      dataset: buildChartDataset(monthlyReportFixture, now, "fixture"),
      layout: null,
      canSave: false,
    };
  }
  if (source.kind === "sheets") {
    // A missing layout tab must not fail the chart data read.
    const [dataset, layout, canWrite] = await Promise.all([
      readDeletionAwareReportRanges(source.accessToken, REPORT_RANGES)
        .then((result) => result.ok ? buildChartDataset(result.ranges.slice(0, 2), now, "sheets") : null)
        .catch(() => null),
      readLayout(source.accessToken),
      getWorkbookWriteAccess(source.owner).then(Boolean),
    ]);
    return {
      today,
      source: "sheets",
      dataset,
      layout,
      canSave: dataset !== null && layout !== null && canWrite,
    };
  }
  return { today, source: "sheets", dataset: null, layout: null, canSave: false };
}
