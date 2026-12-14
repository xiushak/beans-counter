import "server-only";

import { readReportRanges } from "@/lib/sheets/client";
import { CATEGORY_ADDITIONS_RANGE, CATEGORY_RULE_OPTIONS_RANGE, categoryRuleOptions } from "./merchant-rules";

export async function readCategoryOptions(accessToken: string) {
  // The additional columns are created on the first category save.
  const [base, additions] = await Promise.all([
    readReportRanges([CATEGORY_RULE_OPTIONS_RANGE], accessToken),
    readReportRanges([CATEGORY_ADDITIONS_RANGE], accessToken),
  ]);
  return base.ok ? categoryRuleOptions(base.ranges[0], additions.ok ? additions.ranges[0] : undefined) : [];
}
