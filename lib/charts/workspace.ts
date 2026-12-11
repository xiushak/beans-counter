import "server-only";

import { getOwnerSession } from "@/lib/auth/session";
import { isUuid, parseChartConfigs, type ChartConfig } from "@/lib/commands/schema";
import { commandCapabilities } from "@/lib/commands/server";
import { monthlyReportFixture } from "@/lib/reports/fixtures";
import { readReportRanges } from "@/lib/sheets/client";
import { buildChartDataset } from "./dataset";
import type { ChartDataset } from "./series";

const REPORT_RANGES = ["'Budget Data'!A5:G4000", "'Budget Data'!S5:AE4000"];
const CONFIG_RANGE = "'Dashboard Config'!A1:B2";

export type SavedLayout = { revision: string; charts: ChartConfig[] };
export type ChartWorkspace = {
  source: "fixture" | "sheets";
  dataset: ChartDataset | null;
  layout: SavedLayout | null;
};

async function readLayout(): Promise<SavedLayout | null> {
  try {
    const [rows] = await readReportRanges([CONFIG_RANGE]);
    if (rows?.[0]?.[0] !== "Revision" || rows[0][1] !== "Charts") return null;

    const revision = rows[1]?.[0] ?? "";
    const config = rows[1]?.[1] ?? "";
    if (!(revision === "" || isUuid(revision)) || typeof config !== "string") return null;
    if (!revision) return config === "" ? { revision, charts: [] } : null;
    const charts = config ? parseChartConfigs(JSON.parse(config)) : null;
    return charts ? { revision, charts } : null;
  } catch {
    return null;
  }
}

async function loadChartWorkspace(): Promise<ChartWorkspace> {
  const configured = process.env.BUDGET_DATA_SOURCE ?? (process.env.NODE_ENV === "production" ? "" : "fixture");
  if (process.env.VERCEL_ENV === "preview" || configured === "fixture") {
    return {
      source: "fixture",
      dataset: buildChartDataset(monthlyReportFixture, new Date(), "fixture"),
      layout: null,
    };
  }
  if (configured !== "sheets") return { source: "sheets", dataset: null, layout: null };

  // A missing layout tab should not fail the independent report data read.
  const [dataset, layout] = await Promise.all([
    readReportRanges(REPORT_RANGES)
      .then((ranges) => buildChartDataset(ranges, new Date(), "sheets"))
      .catch(() => null),
    readLayout(),
  ]);
  return { source: "sheets", dataset, layout };
}

export async function getChartWorkspaceForOwner() {
  if (!(await getOwnerSession())) return null;

  const workspace = await loadChartWorkspace();
  const canSave = workspace.source === "sheets" && workspace.layout !== null &&
    commandCapabilities().includes("dashboard.save");
  return { workspace, canSave };
}
