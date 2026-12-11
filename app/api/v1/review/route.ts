import { getOwnerReviewQueue } from "@/lib/review/owner-queue";

export async function GET() {
  const headers = { "Cache-Control": "private, no-store" };
  const queue = await getOwnerReviewQueue();
  if (!queue) return Response.json({ error: "Sign in to view the review queue." }, { status: 401, headers });
  if (queue.status === "unavailable") return Response.json({ error: "Review queue unavailable." }, { status: 503, headers });
  return Response.json(queue, { headers });
}
