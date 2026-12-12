import type { EditReceipt, WorkbookEdit } from "./schema";

export class SaveError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

export async function saveWorkbookEdit(edit: WorkbookEdit): Promise<EditReceipt> {
  const response = await fetch("/api/v1/workbook", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    cache: "no-store",
    body: JSON.stringify(edit),
  });
  const receipt = await response.json().catch(() => null);
  if (!response.ok) {
    throw new SaveError(typeof receipt?.error === "string" ? receipt.error : "The workbook save failed.", response.status);
  }
  if (receipt?.id !== edit.requestId || (edit.type === "dashboard.save" && receipt.revision !== edit.requestId)) {
    throw new Error("The workbook save was not confirmed.");
  }
  return receipt;
}
