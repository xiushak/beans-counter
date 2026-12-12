import { getTransactionForOwner } from "@/lib/transactions/service";

const headers = { "Cache-Control": "private, no-store" };

export async function GET(_request: Request, { params }: { params: Promise<{ key: string }> }) {
  const { key } = await params;
  const result = await getTransactionForOwner(key);
  if (result.kind === "signed-out") return Response.json({ error: "Sign in to view transactions." }, { status: 401, headers });
  if (result.kind === "invalid" || result.kind === "missing") {
    return Response.json({ error: "Transaction not found. Refresh the transaction list." }, { status: 404, headers });
  }
  if (result.kind !== "detail") return Response.json({ error: "Transaction unavailable." }, { status: 503, headers });
  return Response.json({ source: result.source, transaction: result.transaction }, { headers });
}
