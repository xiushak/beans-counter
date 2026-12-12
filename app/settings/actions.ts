"use server";

import { redirect } from "next/navigation";
import { signIn } from "@/lib/auth/config";
import { getOwnerSession, getOwnerSheetsAccessToken } from "@/lib/auth/session";
import { INBOX_FILE_SCOPE, SHEETS_READ_SCOPE, usesLiveSheets } from "@/lib/auth/sheets-grant";
import { configuredCommandInboxId, createCommandInbox } from "@/lib/commands/inbox";

export async function connectCommandAccess() {
  if (!(await getOwnerSession())) redirect("/sign-in");
  if (!usesLiveSheets()) redirect("/settings");

  await signIn("google", { redirectTo: "/settings" }, {
    scope: ["openid", SHEETS_READ_SCOPE, INBOX_FILE_SCOPE].join(" "),
    prompt: "consent select_account",
  });
}

type InboxCreation = { id?: string; message?: string };

export async function createCommandInboxForOwner(): Promise<InboxCreation> {
  const owner = await getOwnerSession();
  if (!owner) redirect("/sign-in");
  if (!usesLiveSheets()) return { message: "Inbox setup requires the live workbook connection." };
  if (configuredCommandInboxId()) return { message: "A command inbox is already configured." };

  const token = await getOwnerSheetsAccessToken(owner, "inbox");
  if (!token) return { message: "Connect command access before creating the inbox." };

  try {
    return { id: await createCommandInbox(token) };
  } catch {
    return { message: "Inbox creation wasn’t confirmed. Check Google Drive for Beans Counter Command Inbox before retrying." };
  }
}
