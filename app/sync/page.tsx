import { Suspense } from "react";
import { redirect } from "next/navigation";
import { WorkspaceNav } from "@/components/workspace-nav";
import { getOwnerSession } from "@/lib/auth/session";
import { SyncPanel } from "./sync-panel";

export default function SyncPage() {
  return <Suspense fallback={<p role="status">Loading sync…</p>}><OwnerSync /></Suspense>;
}

async function OwnerSync() {
  if (!(await getOwnerSession())) redirect("/sign-in");
  return (
    <>
      <WorkspaceNav />
      <main className="dashboard-frame dashboard">
        <div className="dashboard__intro"><h1>Sync &amp; review jobs</h1></div>
        <SyncPanel />
      </main>
    </>
  );
}
