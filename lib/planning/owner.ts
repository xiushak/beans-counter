import "server-only";

import { getOwnerWorkbookSource } from "@/lib/reports/owner-source";
import { readReportRanges } from "@/lib/sheets/client";
import { parseTransactions, TRANSACTION_RANGE } from "@/lib/transactions/data";
import { isTransactionDeleted } from "@/lib/transactions/deletion";
import { readTransactionDeletions } from "@/lib/transactions/deletion-workbook";
import { readReimbursementTracker, verifiedReimbursementCharges } from "@/lib/transactions/reimbursements";
import { reimbursementBalancesRange } from "@/lib/transactions/reimbursement-data";
import { workbookTabs } from "@/lib/workbook/sheets";
import {
  readReimbursements, readSubscriptions, RECURRING_HEADERS, REIMBURSEMENT_HEADERS, SCHEDULE_HEADERS, SPLIT_HEADERS,
} from "./data";

async function loadForOwner<T>(
  ranges: string[],
  parse: (rows: readonly (readonly (readonly unknown[])[])[]) => T,
  samples: unknown[][][],
) {
  const source = await getOwnerWorkbookSource();
  if (source.kind === "signed-out") return { status: "signed-out" } as const;
  if (source.kind === "fixture") return { status: "ready", source: "fixture", data: parse(samples) } as const;
  if (source.kind === "sheets") {
    try {
      const result = await readReportRanges(ranges, source.accessToken);
      if (result.ok) return { status: "ready", source: "sheets", data: parse(result.ranges) } as const;
    } catch {
      // A schema failure must stay distinct from a successful empty view.
    }
  }
  return { status: "unavailable" } as const;
}

export function getSubscriptionsForOwner() {
  return loadForOwner(
    ["'Bills & Subscriptions'!A6:J200", "'Bills & Subscriptions'!L6:V200"],
    readSubscriptions,
    [
      [SCHEDULE_HEADERS, ["Sample internet", "Outflow", 40, "Monthly", 46374, "", "Sample card", true, "Upcoming", ""]],
      [RECURRING_HEADERS, ["Sample music", 3, 46347, 9.99, 46349, 9.99, "Monthly", 46377, 9.99, "Detected"]],
    ],
  );
}

export async function getReimbursementsForOwner() {
  const source = await getOwnerWorkbookSource();
  if (source.kind === "signed-out") return { status: "signed-out" } as const;
  if (source.kind === "fixture") {
    return { status: "ready", source: "fixture", data: readReimbursements([
      [REIMBURSEMENT_HEADERS, ["sample-charge", 46350, "Sample shared dinner", 80, 40, 25, 15, 40, 55, "Partial"]],
      [SPLIT_HEADERS, ["sample-charge", 45, "Dining", "Restaurants", "", "Ready"],
        ["sample-charge", 35, "Entertainment", "Events", "", "Ready"]],
    ]) } as const;
  }
  const id = process.env.GOOGLE_SHEETS_SPREADSHEET_ID?.trim();
  if (source.kind !== "sheets" || !id) return { status: "unavailable" } as const;

  try {
    const access = { id, token: source.accessToken };
    const [tabs, result, verifiedCharges] = await Promise.all([
      workbookTabs(access),
      readReportRanges([reimbursementBalancesRange, "'Transaction Review'!R6:W4500"], source.accessToken),
      readReportRanges([TRANSACTION_RANGE], source.accessToken)
        .then((normalized) => normalized.ok ? verifiedReimbursementCharges(parseTransactions(normalized.ranges[0])) : undefined)
        .catch(() => undefined),
    ]);
    if (result.ok) {
      const [tracker, deletions] = await Promise.all([
        readReimbursementTracker(access, tabs), readTransactionDeletions(source.accessToken, tabs),
      ]);
      const data = readReimbursements(result.ranges, {
        overrides: tracker.overrides,
        verifiedCharges,
        isDeleted: (transactionId) => isTransactionDeleted(deletions, transactionId),
      });
      return { status: "ready", source: "sheets", data } as const;
    }
  } catch {
    // Never show old balances as if they incorporated unreadable tracking inputs.
  }
  return { status: "unavailable" } as const;
}
