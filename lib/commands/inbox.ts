import "server-only";

export const COMMAND_INBOX_HEADER = [
  "Operation ID", "Envelope", "Signature", "Status", "Updated At", "Message", "Result", "Attempts",
];

export function configuredCommandInboxId() {
  const value = process.env.BUDGET_INBOX_SPREADSHEET_ID?.trim();
  const ledger = process.env.GOOGLE_SHEETS_SPREADSHEET_ID?.trim();
  return value && ledger && value !== ledger && /^[A-Za-z0-9_-]{1,128}$/.test(value) ? value : undefined;
}

export async function createCommandInbox(accessToken: string): Promise<string> {
  const response = await fetch("https://sheets.googleapis.com/v4/spreadsheets?fields=spreadsheetId", {
    method: "POST",
    headers: { Authorization: "Bearer " + accessToken, "Content-Type": "application/json" },
    cache: "no-store",
    signal: AbortSignal.timeout(10_000),
    body: JSON.stringify({
      properties: { title: "Beans Counter Command Inbox" },
      sheets: [{
        properties: {
          title: "Commands",
          gridProperties: { rowCount: 5101, columnCount: COMMAND_INBOX_HEADER.length, frozenRowCount: 1 },
        },
        data: [{
          rowData: [{ values: COMMAND_INBOX_HEADER.map((stringValue) => ({ userEnteredValue: { stringValue } })) }],
        }],
      }],
    }),
  });
  if (!response.ok) throw new Error("The command inbox could not be created.");
  const { spreadsheetId } = await response.json() as { spreadsheetId?: unknown };
  if (typeof spreadsheetId !== "string" || !/^[A-Za-z0-9_-]{1,128}$/.test(spreadsheetId)) {
    throw new Error("The command inbox ID could not be confirmed.");
  }
  return spreadsheetId;
}
