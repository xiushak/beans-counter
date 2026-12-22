import "server-only";

import type { WorkbookWriteAccess } from "./access";
import { literalText, readGridRow, type WorkbookTab } from "./sheets";

export const auditHeaders = [
  "Operation ID", "Operation SHA-256", "Type", "Applied At", "Actor", "State", "Result", "Target", "Before", "After",
];
export const auditHeaderRange = "'Change History'!A1:J1";

export async function hasWorkbookEditHistory(access: WorkbookWriteAccess, tabs: readonly WorkbookTab[]) {
  if (!tabs.some(({ title }) => title === "Change History")) return false;
  const cells = await readGridRow(access, auditHeaderRange);
  return auditHeaders.every((header, index) => literalText(cells[index]) === header);
}
