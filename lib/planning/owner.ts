import { chartToday } from "../charts/ranges";
import { CASH_RANGES, readActivity, shiftDay } from "./cash-flow";
import "server-only";
import { samplePaycheck } from "./sample-paycheck";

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

import { transactionFixture } from "../transactions/fixtures";
import { subscriptionState, transactionChoices, type SubscriptionData } from "./subscriptions";

export async function getSubscriptionsForOwner() {
  const source = await getOwnerWorkbookSource();
  if (source.kind === "signed-out") return { status: "signed-out" } as const;
  if (source.kind === "fixture") {
    const data: SubscriptionData = {
      ...readSubscriptions([
        [SCHEDULE_HEADERS, ["Sample internet", "Money out", 40, "Monthly", 46374, "Card", "Sample card", true, "Upcoming", ""], samplePaycheck],
        [RECURRING_HEADERS, ["Sample music", 3, 46347, 9.99, 46349, 9.99, "Monthly", 46377, 9.99, "Detected"]],
      ]),
      cards: ["Sample card"], dismissals: [], canDismiss: true, links: [], prepared: true, revision: "",
      transactions: transactionChoices([...transactionFixture,
        [46316, "", "Sample card", "", "Sample music", "Charge", 8.99, "Posted", "", "", "", "music-earlier"],
        [46347, "", "Sample card", "", "Sample music", "Charge", 9.99, "", "", "", "", "music"],
        [46345, "", "Sample card", "", "Sample internet", "Charge", 42, "", "", "", "", "internet"],
      ], () => false, true),
    };
    return { status: "ready", source: "fixture", data } as const;
  }
  const id = process.env.GOOGLE_SHEETS_SPREADSHEET_ID?.trim();
  if (source.kind === "sheets" && id) {
    try {
      const access = { id, token: source.accessToken };
      const [state, result] = await Promise.all([
        workbookTabs(access).then(tabs => subscriptionState(access, tabs)),
        readReportRanges([CASH_RANGES[1]], source.accessToken).catch(() => null),
      ]);
      const data: SubscriptionData = { ...state.data, reconciliationUnavailable: true };
      if (result?.ok) {
        try {
          const today = chartToday();
          const activity = readActivity(result.ranges[0], today, shiftDay(today, -3), today);
          if (!activity.conflict) {
            data.posted = activity.entries.filter(row => row.status === "Posted").map(({ day, name, amount }) => ({ day, name, amount }));
            data.reconciliationUnavailable = activity.review;
          }
        } catch { /* Keep the schedule available with a warning. */ }
      }
      return { status: "ready", source: "sheets", data } as const;
    } catch {
      // Avoid presenting incomplete links as an empty history.
    }
  }
  return { status: "unavailable" } as const;
}

export async function getReimbursementsForOwner() {
  const source = await getOwnerWorkbookSource();
  if (source.kind === "signed-out") return { status: "signed-out" } as const;
  if (source.kind === "fixture") {
    return { status: "ready", source: "fixture", data: readReimbursements([
      [REIMBURSEMENT_HEADERS,
        ["sample-paid", 46348, "Sample concert tickets", 60, 30, 30, 0, 30, 30, "Paid"],
        ["sample-charge", 46350, "Sample shared dinner", 80, 40, 25, 15, 40, 55, "Partial"]],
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
