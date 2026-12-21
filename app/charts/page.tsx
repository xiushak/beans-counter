import { Suspense } from "react";
import { redirect } from "next/navigation";

import { ChartBuilder } from "@/components/charts/chart-builder";
import { WorkspaceNav } from "@/components/workspace-nav";
import { getChartWorkspaceForOwner } from "@/lib/charts/workspace";

export default function ChartsPage() {
  return (
    <Suspense fallback={<p role="status">Loading charts…</p>}>
      <OwnerCharts />
    </Suspense>
  );
}

async function OwnerCharts() {
  const workspace = await getChartWorkspaceForOwner();
  if (!workspace) redirect("/sign-in");

  return (
    <>
      <WorkspaceNav current="/charts" />
      <ChartBuilder workspace={workspace} />
    </>
  );
}
