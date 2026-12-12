import { getChartWorkspaceForOwner } from "@/lib/charts/workspace";

const headers = { "Cache-Control": "private, no-store" };

export async function GET() {
  const workspace = await getChartWorkspaceForOwner();
  if (!workspace) {
    return Response.json({ error: "Sign in to view charts." }, { status: 401, headers });
  }

  if (!workspace.dataset) return Response.json({ error: "Charts unavailable." }, { status: 503, headers });
  return Response.json(workspace, { headers });
}
