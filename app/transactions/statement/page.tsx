import { Suspense } from "react";
import { redirect } from "next/navigation";
import { WorkspaceNav } from "@/components/workspace-nav";
import { getOwnerWorkbookSource } from "@/lib/reports/owner-source";
import { readReportRanges } from "@/lib/sheets/client";
import { parseTransactions, TRANSACTION_RANGE } from "@/lib/transactions/data";
import { transactionIdFromEmail } from "@/lib/transactions/category-overrides";
import { isTransactionDeleted } from "@/lib/transactions/deletion";
import { readTransactionDeletions } from "@/lib/transactions/deletion-workbook";
import { transactionFixture } from "@/lib/transactions/fixtures";
import { sapphire } from "@/lib/transactions/statement";
import styles from "../transactions.module.css";
import { Comparison } from "./comparison";

export default function Page() {
  return (
    <Suspense fallback={<p>Loading card activity…</p>}>
      <Statement />
    </Suspense>
  );
}

async function Statement() {
  const source = await getOwnerWorkbookSource();
  if (source.kind === "signed-out") redirect("/sign-in");
  const sample = source.kind === "fixture";
  const ledger = await (async () => {
    const result =
      source.kind === "sheets" ? await readReportRanges([TRANSACTION_RANGE], source.accessToken) : null;
    if (!sample && !result?.ok) return;
    const deleted = source.kind === "sheets" ? await readTransactionDeletions(source.accessToken) : null;
    return parseTransactions(result?.ok ? result.ranges[0] : transactionFixture).flatMap(
      ({ summary: s, cells }) => {
        if (deleted && isTransactionDeleted(deleted, cells[11])) return [];
        if (sample ? s.card === "Venmo" : s.card !== sapphire || !s.cardEnding) return [];
        return [
          {
            ending: sample ? "1122" : s.cardEnding!,
            date: s.date,
            merchant: s.merchant,
            cents: s.amountMinor,
            refs: cells.slice(13, 15).flatMap((value) => transactionIdFromEmail(value) ?? []),
            authorization: /pending|authoriz|unverified/i.test(s.status ?? ""),
          },
        ];
      },
    );
  })().catch(() => undefined);
  return (
    <>
      <WorkspaceNav current="/transactions" />
      <main className={styles.page}>
        <h1>Compare a statement</h1>
        {ledger?.length ? (
          <Comparison ledger={ledger} sample={sample} />
        ) : (
          <p>Verified Sapphire activity unavailable.</p>
        )}
      </main>
    </>
  );
}
