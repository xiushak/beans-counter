import "server-only";

import { getOwnerSession, getOwnerSheetsAccessToken } from "@/lib/auth/session";

export async function getOwnerWorkbookSource() {
  const owner = await getOwnerSession();
  if (!owner) return { kind: "signed-out" } as const;

  const source = process.env.BUDGET_DATA_SOURCE ?? (process.env.NODE_ENV === "production" ? "" : "fixture");
  if (source === "fixture") return { kind: "fixture" } as const;

  const accessToken = await getOwnerSheetsAccessToken(owner);
  return accessToken ? { kind: "sheets", accessToken, owner } as const : { kind: "unavailable" } as const;
}

export type OwnerWorkbookSource = Awaited<ReturnType<typeof getOwnerWorkbookSource>>;
