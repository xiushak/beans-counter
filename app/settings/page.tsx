import { Suspense } from "react";
import { redirect } from "next/navigation";
import { WorkspaceNav } from "@/components/workspace-nav";
import { getOwnerAuthConfig } from "@/lib/auth/config";
import { getOwnerSession } from "@/lib/auth/session";
import { usesLiveSheets } from "@/lib/auth/sheets-grant";
import { getWorkbookWriteAccess } from "@/lib/workbook/access";
import { connectWorkbookEditing } from "./actions";
import { PrepareWorkbookForm } from "./prepare-workbook-form";
import { WorkbookPicker } from "./workbook-picker";

export default function SettingsPage() {
  return <Suspense fallback={<p role="status">Loading settings…</p>}><OwnerSettings /></Suspense>;
}

async function OwnerSettings() {
  const owner = await getOwnerSession();
  if (!owner) redirect("/sign-in");

  const live = usesLiveSheets();
  const access = live && await getWorkbookWriteAccess(owner);
  const clientId = getOwnerAuthConfig()?.clientId;
  const workbookId = process.env.GOOGLE_SHEETS_SPREADSHEET_ID?.trim();
  const projectNumber = process.env.GOOGLE_CLOUD_PROJECT_NUMBER?.trim();
  const apiKey = process.env.GOOGLE_PICKER_API_KEY?.trim();
  const picker = clientId && workbookId && projectNumber && apiKey;

  return (
    <>
      <WorkspaceNav />
      <main className="dashboard-frame dashboard">
        <div className="dashboard__intro"><h1>Settings</h1></div>
        <section className="report-panel grid gap-3">
          <h2>Workbook editing</h2>
          {!live && <p>Workbook editing is available with a live Sheets connection.</p>}
          {access ? (
            <>
              <p>Editing is connected. Prepare the workbook’s audit, review, and chart tabs before the first save.</p>
              <PrepareWorkbookForm />
            </>
          ) : live && (
            <>
              <p>Select the budgeting spreadsheet in Google Picker and enable edits for your account.</p>
              {picker ? <WorkbookPicker {...{ clientId, workbookId, projectNumber, apiKey }} /> : (
                <p>Google Picker needs a project number and API key in the app’s environment.</p>
              )}
              {picker && <form action={connectWorkbookEditing}>
                <button className="account-action" type="submit">Reconnect an already selected workbook</button>
              </form>}
            </>
          )}
        </section>
      </main>
    </>
  );
}
