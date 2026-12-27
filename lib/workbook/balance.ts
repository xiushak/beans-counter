import { date, money } from "../planning/data";
import type { WorkbookEdit } from "./schema";
import { effectiveValue, literalText, updateRow, WorkbookWriteError, type readGridRows } from "./sheets";

export function planBalance(sheetId: number, [headers, cells = []]: Awaited<ReturnType<typeof readGridRows>>,
  payload: Extract<WorkbookEdit, { type: "checking.reconcile" }>["payload"]) {
  if (literalText(headers?.[0]) !== "Opening balance" || literalText(headers?.[3]) !== "Balance as of" ||
      [cells[1], cells[4]].some(cell => cell?.userEnteredValue && cell.userEnteredValue.numberValue === undefined)) {
    throw new WorkbookWriteError("Check the balance layout and formulas before saving.", 422);
  }
  const { balance, day, expected, asOf } = payload;
  if (money(effectiveValue(cells[1])) !== expected || date(effectiveValue(cells[4])) !== asOf) {
    throw new WorkbookWriteError("The recorded balance changed. Refresh before reconciling.", 409);
  }
  const serial = Date.parse(day) / 86400000 + 25569;
  return {
    requests: [updateRow(sheetId, 4, 2, [balance / 100]), updateRow(sheetId, 4, 5, [serial])],
    audit: ["Checking closing balance", JSON.stringify({ expected, asOf }), JSON.stringify({ balance, day })] as [string, string, string],
  };
}
