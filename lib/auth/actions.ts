"use server";

import { cookies } from "next/headers";
import { landing } from "../preferences/display";
import { redirect } from "next/navigation";
import { getOwnerAuthConfig, signIn, signOut } from "./config";
import { getOwnerSession } from "./session";
import { usesLiveSheets } from "./sheets-grant";

export async function signInAsOwner(): Promise<void> {
  if (!getOwnerAuthConfig()) redirect("/sign-in");
  await signIn("google", { redirectTo: landing((await cookies()).get("beans-home")?.value) });
}

export async function signOutOwner(): Promise<void> {
  if (!getOwnerAuthConfig()) redirect("/sign-in");
  await signOut({ redirectTo: "/sign-in" });
}

export async function reconnectGoogleSheets(): Promise<void> {
  if (!(await getOwnerSession()) || !usesLiveSheets()) redirect("/sign-in");
  await signIn("google", { redirectTo: "/" }, { prompt: "consent select_account" });
}
