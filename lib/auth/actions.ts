"use server";

import { redirect } from "next/navigation";
import { getOwnerAuthConfig, signIn, signOut } from "./config";

export async function signInAsOwner(): Promise<void> {
  if (!getOwnerAuthConfig()) redirect("/sign-in");
  await signIn("google", { redirectTo: "/" });
}

export async function signOutOwner(): Promise<void> {
  if (!getOwnerAuthConfig()) redirect("/sign-in");
  await signOut({ redirectTo: "/sign-in" });
}
