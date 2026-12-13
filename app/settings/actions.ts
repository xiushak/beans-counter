"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { signIn } from "@/lib/auth/config";
import { getOwnerSession } from "@/lib/auth/session";
import { WORKBOOK_FILE_SCOPE, SHEETS_READ_SCOPE, usesLiveSheets } from "@/lib/auth/sheets-grant";
import { getWorkbookWriteAccess } from "@/lib/workbook/access";
import { WorkbookWriteError } from "@/lib/workbook/sheets";
import { assignMissingRecordIds, prepareWorkbook } from "@/lib/workbook/write";

export async function connectWorkbookEditing() {
  if (!(await getOwnerSession())) redirect("/sign-in");
  if (!usesLiveSheets()) redirect("/settings");

  await signIn("google", { redirectTo: "/settings" }, {
    scope: ["openid", SHEETS_READ_SCOPE, WORKBOOK_FILE_SCOPE].join(" "),
    access_type: "offline",
    prompt: "consent select_account",
  });
}

export async function prepareWorkbookForOwner(): Promise<{ message: string }> {
  const owner = await getOwnerSession();
  if (!owner) redirect("/sign-in");

  const access = await getWorkbookWriteAccess(owner);
  if (!access) return { message: "Connect workbook editing before preparing the workbook." };
  try {
    await prepareWorkbook(access);
  } catch (error) {
    return { message: error instanceof WorkbookWriteError ? error.message : "Workbook setup could not be confirmed. You can retry." };
  }
  revalidatePath("/charts");
  revalidatePath("/review");
  return { message: "Workbook edit tabs are ready." };
}

export async function assignRecordIdsForOwner(): Promise<{ message: string }> {
  const owner = await getOwnerSession();
  if (!owner) redirect("/sign-in");

  const access = await getWorkbookWriteAccess(owner);
  if (!access) return { message: "Connect workbook editing before assigning record IDs." };
  try {
    const count = await assignMissingRecordIds(access);
    revalidatePath("/transactions", "layout");
    return { message: count ? `Assigned record IDs to ${count} transaction${count === 1 ? "" : "s"}.` : "All eligible transactions already have record IDs." };
  } catch (error) {
    return { message: error instanceof WorkbookWriteError ? error.message : "Record ID setup could not be confirmed. You can retry." };
  }
}
