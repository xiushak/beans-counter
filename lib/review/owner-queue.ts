import "server-only";

import { receiptUsage } from "../transactions/reimbursement-credits";
import { eventId } from "../transactions/checking";
import { readReimbursementTracker } from "../transactions/reimbursements";
import { workbookTabs } from "../workbook/sheets";
import { readTransactionDeletions } from "@/lib/transactions/deletion-workbook";
import { indexTransactionsById, parseTransactions } from "@/lib/transactions/data";
import { transactionFixture } from "@/lib/transactions/fixtures";
import { readLiveTransactionIndex, readRefundRows } from "@/lib/transactions/service";
import { indexRefundLinks } from "@/lib/transactions/refund-links";
import { getWorkbookWriteAccess } from "@/lib/workbook/access";
import { getOwnerWorkbookSource } from "@/lib/reports/owner-source";
import { readReportRanges } from "@/lib/sheets/client";
import { attachReviewDecisions, buildReviewQueue, reviewDecisionRange, reviewHeader, type ReviewQueue } from "./queue";

import { MERCHANT_RULES_RANGE, readMerchantRules } from "./merchant-rules";

import { readCategoryOptions } from "./owner-categories";
import { attachReviewTransactions, pendingRefunds } from "./transactions";
import { venmoCategories, venmoQueue, venmoRange } from "./venmo";

const REVIEW_RANGES = ["'Transaction Review'!A6:H4500", "'Transaction Review'!AA7:AH4500"];

export async function getOwnerReviewQueue(): Promise<ReviewQueue | null> {
  const source = await getOwnerWorkbookSource();
  if (source.kind === "signed-out") return null;
  if (source.kind === "fixture") {
    const transactions = indexTransactionsById(parseTransactions(transactionFixture), true);
    const queue = buildReviewQueue([
      reviewHeader,
      [46341, "Weekend Cafe", 50, "Unverified", "Check posting", "sample-3"],
      [46348, "Neighborhood Market", -9, "Pending refund", "Pending refund", "sample-5"],
    ], [], "fixture");
    return { ...queue, items: attachReviewTransactions(queue.items, transactions) };
  }
  if (source.kind === "sheets") {
    try {
      const [result, journal, writeAccess, ruleData, categories, transactions, deletions, refundRows, receipts] = await Promise.all([
        readReportRanges(REVIEW_RANGES, source.accessToken),
        readReportRanges([reviewDecisionRange], source.accessToken),
        getWorkbookWriteAccess(source.owner),
        readReportRanges([MERCHANT_RULES_RANGE, "'Change History'!A1"], source.accessToken).catch(() => null),
        readCategoryOptions(source.accessToken),
        readLiveTransactionIndex(source.accessToken),
        readTransactionDeletions(source.accessToken),
        readRefundRows(source.accessToken),
        readReportRanges([venmoRange, venmoCategories], source.accessToken),
      ]);
      if (result.ok) {
        const [rows, evidence] = result.ranges;
        const queue = buildReviewQueue(rows, evidence, "sheets", process.env.GOOGLE_SHEETS_SPREADSHEET_ID?.trim());
        const current = journal.ok
          ? attachReviewDecisions(queue, journal.ranges[0], source.owner.subject) : queue;
        const rules = ruleData?.ok ? readMerchantRules(ruleData.ranges[0]) : null;
        const ruleEditor = rules && categories.length ? {
          rules, categories, canAdd: Boolean(writeAccess) && ruleData?.ok === true &&
            ruleData.ranges[1][0]?.[0] === "Operation ID",
        } : undefined;
        const links = indexRefundLinks(refundRows, transactions, deletions);
        const items = attachReviewTransactions(current.items, transactions, deletions, links);
        items.push(...pendingRefunds(items, transactions, links));
        let venmo;
        if (receipts.ok) {
          try {
            const candidate = venmoQueue(receipts.ranges[0], receipts.ranges[1], transactions, deletions);
            const access = { id: process.env.GOOGLE_SHEETS_SPREADSHEET_ID!.trim(), token: source.accessToken };
            const tracker = await readReimbursementTracker(access, await workbookTabs(access));
            const usage = receiptUsage(tracker.overrides);
            venmo = { ...candidate, items: candidate.items.flatMap(item => {
              const claimed = usage.get(eventId("venmo", item.id)) ?? 0;
              if (!claimed) return [item];
              if (claimed === item.amount || claimed === Infinity) return [];
              return [{ ...item, remaining: item.amount - claimed }];
            }) };
          }
          catch { /* Show a separate unavailable state without hiding card review. */ }
        }
        return { ...current, items, ruleEditor, categories, venmo, canRecord: Boolean(writeAccess) && current.decisionHistory === "available" };
      }
    } catch {
      // An unreadable queue must not present as a successful empty result.
    }
  }
  return { status: "unavailable", source: "sheets", decisionHistory: "unavailable", items: [] };
}
