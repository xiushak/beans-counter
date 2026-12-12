import { Suspense } from "react";
import { redirect } from "next/navigation";
import { WorkspaceNav } from "@/components/workspace-nav";
import { getOwnerSession, getOwnerSheetsAccessToken } from "@/lib/auth/session";
import { usesLiveSheets } from "@/lib/auth/sheets-grant";
import { configuredCommandInboxId } from "@/lib/commands/inbox";
import { commandCapabilities } from "@/lib/commands/server";
import { connectCommandAccess } from "./actions";
import { CreateInboxForm } from "./create-inbox-form";

export default function SettingsPage() {
  return <Suspense fallback={<p role="status">Loading settings…</p>}><OwnerSettings /></Suspense>;
}

async function OwnerSettings() {
  const owner = await getOwnerSession();
  if (!owner) redirect("/sign-in");

  const live = usesLiveSheets();
  const hasAccess = live && Boolean(await getOwnerSheetsAccessToken(owner, "inbox"));
  const inboxId = configuredCommandInboxId();
  const enabled = commandCapabilities().length;

  return (
    <>
      <WorkspaceNav />
      <main className="dashboard-frame dashboard">
        <div className="dashboard__intro"><h1>Settings</h1></div>
        <section className="report-panel grid gap-3">
          <h2>Command inbox</h2>
          <p>The inbox holds requests for your Apps Script worker to apply to the budgeting workbook.</p>
          {!live && <p>Inbox setup is available on the live deployment.</p>}
          {live && !hasAccess && (
            <form action={connectCommandAccess} className="grid gap-2 justify-items-start">
              <p>Approve access to files Beans Counter creates or you open with it.</p>
              <button className="account-action" type="submit">{inboxId ? "Reconnect command access" : "Connect command access"}</button>
            </form>
          )}
          {hasAccess && !inboxId && <CreateInboxForm />}
          {inboxId && <p>{enabled ? enabled + " commands configured." : "Inbox configured. The worker is awaiting command configuration."}</p>}
          <a className="underline" href="https://github.com/xiushak/beans-counter/tree/main/apps-script">Apps Script worker setup</a>
        </section>
      </main>
    </>
  );
}
