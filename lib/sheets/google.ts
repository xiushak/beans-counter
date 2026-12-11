import "server-only";
import { JWT } from "google-auth-library";

const SCOPES = {
  read: "https://www.googleapis.com/auth/spreadsheets.readonly",
  write: "https://www.googleapis.com/auth/spreadsheets",
};

const accounts = new Map<keyof typeof SCOPES, JWT>();

export async function getSheetsToken(access: keyof typeof SCOPES) {
  let account = accounts.get(access);
  if (!account) {
    const credentials: {
      type?: unknown;
      client_email?: unknown;
      private_key?: unknown;
    } | null = JSON.parse(process.env.GOOGLE_SHEETS_CREDENTIALS_JSON ?? "null");

    if (
      credentials?.type !== "service_account" ||
      typeof credentials.client_email !== "string" || !credentials.client_email ||
      typeof credentials.private_key !== "string" || !credentials.private_key
    ) {
      throw new Error("The Sheets credentials are unavailable.");
    }

    account = new JWT({
      email: credentials.client_email,
      key: credentials.private_key,
      scopes: [SCOPES[access]],
    });
    accounts.set(access, account);
  }

  const { token } = await account.getAccessToken();
  if (!token) throw new Error("The Sheets access token is unavailable.");
  return token;
}
