import "server-only";

import { getWorkbookWriteAccess } from "@/lib/workbook/access";
import { getOwnerWorkbookSource } from "@/lib/reports/owner-source";
import { readReportRanges } from "@/lib/sheets/client";
import { attachReviewDecisions, buildReviewQueue, reviewHeader, type ReviewQueue } from "./queue";

import { CATEGORY_RULE_OPTIONS_RANGE, categoryRuleOptions, MERCHANT_RULES_RANGE, readMerchantRules } from "./merchant-rules";

const REVIEW_RANGES = ["'Transaction Review'!A6:H4500", "'Transaction Review'!AA7:AH4500"];
const JOURNAL_RANGE = "'Review Decisions'!A1:G5002";

export async function getOwnerReviewQueue(): Promise<ReviewQueue | null> {
  const source = await getOwnerWorkbookSource();
  if (source.kind === "signed-out") return null;
  if (source.kind === "fixture") {
    return buildReviewQueue([
      reviewHeader,
      [46353, "Sample bookstore", 12.4, "Charge alert", "Uncategorized", "fixture-review-0001"],
      [46350, "Sample market", -6.75, "Pending credit", "Pending refund", "fixture-review-0002"],
    ], [], "fixture");
  }
  if (source.kind === "sheets") {
    try {
      const [result, journal, writeAccess, ruleData] = await Promise.all([
        readReportRanges(REVIEW_RANGES, source.accessToken),
        readReportRanges([JOURNAL_RANGE], source.accessToken),
        getWorkbookWriteAccess(source.owner),
        readReportRanges([MERCHANT_RULES_RANGE, CATEGORY_RULE_OPTIONS_RANGE, "'Change History'!A1"], source.accessToken)
          .catch(() => null),
      ]);
      if (result.ok) {
        const [rows, evidence] = result.ranges;
        const queue = buildReviewQueue(rows, evidence, "sheets", process.env.GOOGLE_SHEETS_SPREADSHEET_ID?.trim());
        const current = journal.ok
          ? attachReviewDecisions(queue, journal.ranges[0], source.owner.subject) : queue;
        const rules = ruleData?.ok ? readMerchantRules(ruleData.ranges[0]) : null;
        const categories = ruleData?.ok ? categoryRuleOptions(ruleData.ranges[1]) : [];
        const ruleEditor = rules && categories.length ? {
          rules, categories, canAdd: Boolean(writeAccess) && ruleData?.ok === true &&
            ruleData.ranges[2][0]?.[0] === "Operation ID",
        } : undefined;
        return { ...current, ruleEditor, canRecord: Boolean(writeAccess) && current.decisionHistory === "available" };
      }
    } catch {
      // An unreadable queue must not present as a successful empty result.
    }
  }
  return { status: "unavailable", source: "sheets", decisionHistory: "unavailable", items: [] };
}
