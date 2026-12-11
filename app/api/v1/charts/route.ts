import { getChartWorkspaceForOwner } from "@/lib/charts/workspace";

const headers = { "Cache-Control": "private, no-store" };

export async function GET() {
  const result = await getChartWorkspaceForOwner();
  if (!result) {
    return Response.json({ error: "Sign in to view charts." }, { status: 401, headers });
  }

  return Response.json({ ...result.workspace, canSave: result.canSave }, { headers });
}
