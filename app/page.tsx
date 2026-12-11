import { Suspense } from "react";
import { redirect } from "next/navigation";

import { Dashboard } from "@/components/dashboard/dashboard";
import { signOutOwner } from "@/lib/auth/actions";
import { getMonthlyReportForOwner } from "@/lib/reports/owner-report";

type SearchParams = Promise<{ month?: string | string[] }>;

export default function Home({ searchParams }: { searchParams: SearchParams }) {
  return (
    <Suspense fallback={<p role="status">Loading dashboard…</p>}>
      <OwnerDashboard searchParams={searchParams} />
    </Suspense>
  );
}

async function OwnerDashboard({ searchParams }: { searchParams: SearchParams }) {
  const { month } = await searchParams;
  const result = await getMonthlyReportForOwner(month);

  if (result.kind === "signed-out") redirect("/sign-in");
  if (result.kind === "invalid-month") redirect("/");

  return (
    <Dashboard
      report={result.report}
      sessionControl={
        <form action={signOutOwner}>
          <button className="account-action" type="submit">
            Sign out
          </button>
        </form>
      }
    />
  );
}
