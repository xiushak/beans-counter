import { BeansproutLoading } from "@/lib/delights/beansprout-loading";
import { childKey, parseChild } from "@/lib/reports/category-filters";
import { Suspense } from "react";
import { redirect } from "next/navigation";

import { TransactionDialogProvider } from "@/components/transactions/transaction-dialog";
import { Dashboard } from "@/components/dashboard/dashboard";
import { reconnectGoogleSheets, signOutOwner } from "@/lib/auth/actions";
import { MAX_CATEGORY_LENGTH } from "@/lib/transactions/types";
import { getMonthlyReportForOwner } from "@/lib/reports/owner-report";

type SearchParams = Promise<{ month?: string | string[]; card?: string | string[]; child?: string | string[]; category?: string | string[] }>;

export default function Home({ searchParams }: { searchParams: SearchParams }) {
  return (
    <Suspense fallback={<BeansproutLoading label="Loading dashboard…" />}>
      <OwnerDashboard searchParams={searchParams} />
    </Suspense>
  );
}

async function OwnerDashboard({ searchParams }: { searchParams: SearchParams }) {
  const { month, category, card, child } = await searchParams;
  function selections(value?: string | string[]) {
    return [...new Set([value ?? ""].flat().map(item => item.trim()).filter(Boolean))];
  }
  const result = await getMonthlyReportForOwner(month, true);

  if (result.kind === "signed-out") redirect("/sign-in");
  if (result.kind === "invalid-month") redirect("/");
  if (result.kind === "sheets-authorization-required") {
    return (
      <main className="grid min-h-dvh place-items-center px-6 py-12">
        <section className="w-full max-w-sm space-y-5">
          <h1 className="text-3xl font-semibold tracking-tight">Connect Google Sheets</h1>
          <p className="panel-empty">
            Give Beans Counter read-only access with your Google account to load your budgeting workbook.
          </p>
          <div className="flex flex-wrap gap-2">
            <form action={reconnectGoogleSheets}>
              <button className="account-action account-action--primary" type="submit">Connect Google Sheets</button>
            </form>
            <form action={signOutOwner}>
              <button className="account-action" type="submit">Sign out</button>
            </form>
          </div>
        </section>
      </main>
    );
  }

  return (
    <TransactionDialogProvider>
      <Dashboard
        report={result.report}
        cashFlow={result.cashFlow}
        cards={selections(card)}
        childKeys={selections(child).flatMap(value => {
          const pair = parseChild(value);
          return pair ? [childKey(...pair)] : [];
        })}
        categories={selections(category).filter(item => item.length <= MAX_CATEGORY_LENGTH)}
        sessionControl={
          <div className="flex flex-wrap gap-2">
            {result.canReconnectSheets && result.report.status === "unavailable" ? (
              <form action={reconnectGoogleSheets}>
                <button className="account-action" type="submit">Reconnect Google Sheets</button>
              </form>
            ) : null}
            <form action={signOutOwner}>
              <button className="account-action" type="submit">Sign out</button>
            </form>
          </div>
        }
      />
    </TransactionDialogProvider>
  );
}
