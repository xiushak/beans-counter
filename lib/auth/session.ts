import "server-only";
import { connection } from "next/server";
import { auth, getOwnerAuthConfig } from "./config";

export async function getOwnerSession(): Promise<{ subject: string } | null> {
  await connection();

  const config = getOwnerAuthConfig();
  if (!config) return null;

  const session = await auth();
  return session?.user?.id === config.subject ? { subject: config.subject } : null;
}
