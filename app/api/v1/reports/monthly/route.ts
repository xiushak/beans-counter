import { getMonthlyReportForOwner } from "@/lib/reports/owner-report";

const headers = { "Cache-Control": "private, no-store" };

export async function GET(request: Request) {
  const monthValues = new URL(request.url).searchParams.getAll("month");
  const month = monthValues.length > 1 ? monthValues : monthValues[0];
  const result = await getMonthlyReportForOwner(month);

  if (result.kind === "signed-out") {
    return Response.json({ error: "Sign in to view reports." }, { status: 401, headers });
  }
  if (result.kind === "invalid-month") {
    return Response.json({ error: "Use a single month in YYYY-MM format." }, { status: 400, headers });
  }
  if (result.kind === "sheets-authorization-required") {
    return Response.json({ error: "Connect Google Sheets to view reports." }, { status: 403, headers });
  }
  if (result.report.status === "unavailable") {
    return Response.json(
      { error: "Report unavailable.", reason: result.report.reason },
      { status: 503, headers },
    );
  }

  // Prior-month transaction details are only needed for the Overview drill-down.
  return Response.json({ ...result.report, comparison: undefined }, { headers });
}
