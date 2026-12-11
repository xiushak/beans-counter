import "server-only";

import { getOwnerSession } from "@/lib/auth/session";
import { readReportRanges } from "@/lib/sheets/client";
import { attachReviewDecisions, buildReviewQueue, reviewDecisionHeader, reviewHeader, type ReviewQueue } from "./queue";

export async function getOwnerReviewQueue(): Promise<ReviewQueue | null> {
  const owner = await getOwnerSession();
  if (!owner) return null;
  const source = process.env.BUDGET_DATA_SOURCE ?? (process.env.NODE_ENV === "production" ? "" : "fixture");
  if (source === "fixture") {
    const fixture = buildReviewQueue([
      reviewHeader,
      [45675, "Sample bookstore", 12.4, "Charge alert", "Uncategorized", "fixture-review-0001"],
      [45672, "Sample market", -6.75, "Pending credit", "Pending refund", "fixture-review-0002"],
      [45670, "Sample café", 7, "Charge alert", "Uncategorized", "fixture-review-0003"],
    ], [], "fixture");
    const sample = fixture.items[2];
    const snapshot = { dateSerial: sample.dateSerial, merchant: sample.merchant, amountMinor: sample.amountMinor,
      alertStatus: sample.alertStatus, reason: sample.reason };
    return attachReviewDecisions(fixture, [reviewDecisionHeader,
      ["sample-operation", sample.transactionId, "defer", "Check at month end.", "2025-02-01T00:00:00.000Z", owner.subject, JSON.stringify(snapshot)],
    ], owner.subject);
  }
  if (source === "sheets") {
    try {
      const [[rows, evidence], journal] = await Promise.all([
        readReportRanges(["'Transaction Review'!A6:H4500", "'Transaction Review'!AA7:AH4500"]),
        readReportRanges(["'Review Decisions'!A1:G5002"]).catch(() => null),
      ]);
      const queue = buildReviewQueue(rows, evidence, "sheets", process.env.GOOGLE_SHEETS_SPREADSHEET_ID?.trim());
      return journal ? attachReviewDecisions(queue, journal[0], owner.subject) : queue;
    } catch {
      // Preserve the distinction between an empty queue and an unreadable source.
    }
  }
  return { status: "unavailable", source: "sheets", decisionHistory: "unavailable", items: [] };
}
