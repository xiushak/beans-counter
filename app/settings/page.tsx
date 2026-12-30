import { TransactionVisibility } from "@/components/transactions/visibility";
import { chartToday } from "@/lib/charts/ranges";
import { CategoryBudgets } from "./category-budgets";
import { monthlyReportFixture } from "@/lib/reports/fixtures";
import { BeansproutLoading } from "@/lib/delights/beansprout-loading";
import { DisplaySettings } from "./display-settings";
import { SettingsCat } from "@/lib/delights/settings-cat";
import { Suspense } from "react";
import { redirect } from "next/navigation";
import { WorkspaceNav } from "@/components/workspace-nav";
import { getOwnerAuthConfig } from "@/lib/auth/config";
import { getOwnerSession, ownerHasRenewableWorkbookGrant } from "@/lib/auth/session";
import { usesLiveSheets } from "@/lib/auth/sheets-grant";
import { readCategoryOptions } from "@/lib/review/owner-categories";
import { recordIdColumn } from "@/lib/transactions/data";
import { checkWorkbookWriteAccess } from "@/lib/workbook/access";
import { checkPlanningSetup } from "@/lib/workbook/compatibility";
import { connectWorkbookEditing } from "./actions";
import { SettingsCategories } from "./settings-categories";
import { AssignRecordIdsForm, PrepareWorkbookForm } from "./prepare-workbook-form";
import { WorkbookPicker } from "./workbook-picker";

export default function SettingsPage() {
  return <Suspense fallback={<BeansproutLoading label="Loading settings…" animation="curled" />}><OwnerSettings /></Suspense>;
}

async function OwnerSettings() {
  const owner = await getOwnerSession();
  if (!owner) redirect("/sign-in");

  const live = usesLiveSheets();
  const [access, renewable] = live ? await Promise.all([
    checkWorkbookWriteAccess(owner), ownerHasRenewableWorkbookGrant(owner),
  ]) : [null, false];
  const [categories, issues] = access?.kind === "granted" ? await Promise.all([
    readCategoryOptions(access.access.token), checkPlanningSetup(access.access),
  ]) : [[], []];
  const canAssignIds = recordIdColumn(process.env.BUDGET_RECORD_ID_COLUMN) === "AB";
  const clientId = getOwnerAuthConfig()?.clientId;
  const workbookId = process.env.GOOGLE_SHEETS_SPREADSHEET_ID?.trim();
  const projectNumber = process.env.GOOGLE_CLOUD_PROJECT_NUMBER?.trim();
  const apiKey = process.env.GOOGLE_PICKER_API_KEY?.trim();
  const picker = clientId && workbookId && projectNumber && apiKey;

  return (
    <>
      <WorkspaceNav current="/settings" />
      <main className="dashboard-frame dashboard">
        <div className="dashboard__intro">
          <h1>Settings</h1>
          <SettingsCat />
        </div>
        <DisplaySettings />
        <TransactionVisibility />
        <CategoryBudgets currentMonth={chartToday().slice(0, 7)} categories={live ? categories.map(row => row.category)
          : monthlyReportFixture[1].slice(1).map(row => String(row[6]))} />
        <section className="report-panel grid gap-3">
          <h2>Workbook editing</h2>
          {!live && <p>Workbook editing is available with a live Sheets connection.</p>}
          {access?.kind === "unavailable" && (
            <p role="status">Google workbook access could not be verified. Reload Settings to try again.</p>
          )}
          {access?.kind === "granted" && (
            <>
              <p>{renewable ? "Editing is connected with automatic renewal during this session." : "Editing is connected. Enable automatic renewal to keep editing when the Google token expires."}</p>
              {!renewable && <form action={connectWorkbookEditing}>
                <button className="account-action" type="submit">Enable automatic renewal</button>
              </form>}
              <PrepareWorkbookForm />
              {issues.length > 0 && <div role="status">
                <h3>Workbook setup needs attention</h3>
                <ul>{issues.map(issue => <li key={issue}>{issue}</li>)}</ul>
              </div>}
              {canAssignIds ? <>
                <p>Assign IDs to new transactions before editing them. Existing IDs are kept.</p>
                <AssignRecordIdsForm />
              </> : <p>Transaction corrections are paused pending verification of the email importer.</p>}
            </>
          )}
          {access?.kind === "denied" && (
            <>
              <p>Reconnect if you already selected the workbook. For first-time setup, select it in Google Picker and enable editing.</p>
              {picker ? <WorkbookPicker {...{ clientId, workbookId, projectNumber, apiKey }} /> : (
                <p>Google Picker needs a project number and API key in the app’s environment.</p>
              )}
              <form action={connectWorkbookEditing}>
                <button className="account-action" type="submit">Reconnect an already selected workbook</button>
              </form>
            </>
          )}
        </section>
        <section id="categories" className="report-panel grid gap-3 mt-4" aria-labelledby="categories-heading">
          <h2 id="categories-heading">Categories</h2>
          {categories.length > 0 ? <SettingsCategories categories={categories} /> : (
            <p className="report-panel__description">{access?.kind === "granted"
              ? "Categories could not be read. Reload Settings to try again."
              : "Connect workbook editing to add categories and subcategories."}</p>
          )}
        </section>
      </main>
    </>
  );
}
