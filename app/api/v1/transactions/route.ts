import { getTransactionsForOwner } from "@/lib/transactions/service";

const headers = { "Cache-Control": "private, no-store" };

export async function GET(request: Request) {
  const result = await getTransactionsForOwner(new URL(request.url).searchParams);
  if (result.kind === "signed-out") return Response.json({ error: "Sign in to view transactions." }, { status: 401, headers });
  if (result.kind === "invalid") return Response.json({ error: "Use valid transaction filters." }, { status: 400, headers });
  if (result.kind !== "list") return Response.json({ error: "Transactions unavailable." }, { status: 503, headers });
  return Response.json(result.list, { headers });
}
