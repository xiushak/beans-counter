import { BeansproutLoading } from "@/lib/delights/beansprout-loading";
import { Suspense } from "react";
import { redirect } from "next/navigation";

import { ChartBuilder } from "@/components/charts/chart-builder";
import { WorkspaceNav } from "@/components/workspace-nav";
import { getChartWorkspaceForOwner } from "@/lib/charts/workspace";

export default function ChartsPage() {
  return (
    <Suspense fallback={<BeansproutLoading label="Loading charts…" animation="curled" />}>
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
