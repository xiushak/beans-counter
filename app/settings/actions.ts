"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { getOwnerAuthConfig, signIn } from "@/lib/auth/config";
import { getOwnerSession } from "@/lib/auth/session";
import { WORKBOOK_FILE_SCOPE, SHEETS_READ_SCOPE, usesLiveSheets } from "@/lib/auth/sheets-grant";
import { checkWorkbookWriteAccess } from "@/lib/workbook/access";
import { WorkbookWriteError } from "@/lib/workbook/sheets";
import { assignMissingRecordIds, prepareWorkbook } from "@/lib/workbook/write";

const retryAccessMessage = "Google workbook access could not be verified. Try again shortly.";

async function hasAuthorizedOrigin() {
  const config = getOwnerAuthConfig();
  return Boolean(config && (await headers()).get("origin") === config.origin);
}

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
  if (!(await hasAuthorizedOrigin())) return { message: "This request origin is not authorized." };

  const result = await checkWorkbookWriteAccess(owner);
  if (result.kind === "unavailable") return { message: retryAccessMessage };
  if (result.kind === "denied") return { message: "Connect workbook editing before preparing the workbook." };
  try {
    await prepareWorkbook(result.access);
  } catch (error) {
    return { message: error instanceof WorkbookWriteError ? error.message : "Workbook setup could not be confirmed. You can retry." };
  }
  revalidatePath("/charts");
  revalidatePath("/subscriptions");
  revalidatePath("/settings");
  revalidatePath("/review");
  return { message: "Workbook edit tabs are ready." };
}

export async function assignRecordIdsForOwner(): Promise<{ message: string }> {
  const owner = await getOwnerSession();
  if (!owner) redirect("/sign-in");
  if (!(await hasAuthorizedOrigin())) return { message: "This request origin is not authorized." };

  const result = await checkWorkbookWriteAccess(owner);
  if (result.kind === "unavailable") return { message: retryAccessMessage };
  if (result.kind === "denied") return { message: "Connect workbook editing before assigning record IDs." };
  try {
    const count = await assignMissingRecordIds(result.access);
    revalidatePath("/transactions", "layout");
    return { message: count ? `Assigned record IDs to ${count} transaction${count === 1 ? "" : "s"}.` : "All eligible transactions already have record IDs." };
  } catch (error) {
    return { message: error instanceof WorkbookWriteError ? error.message : "Record ID setup could not be confirmed. You can retry." };
  }
}
