import { isSheetErrorText } from "../sheets/cells";
import { hasCategoryEmail } from "./category-overrides";

export const GROSS_REPORT_HEADER = ["Date", "Time", "Card", "Ending", "Merchant", "Type", "Amount"] as const;
export const NET_REPORT_HEADER = [
  "Date", "Card", "Merchant", "Type", "Amount", "Status", "Category",
  "Subcategory", "Tags", "Transaction ID", "Monthly row URL", "Gmail URL", "Budget spending",
] as const;

export function matchesGrossTransaction(gross: readonly unknown[], canonical: readonly unknown[]): boolean {
  return GROSS_REPORT_HEADER.every((_, column) => (gross[column] ?? "") === (canonical[column] ?? ""));
}

const netTextColumns = [[1, 2], [2, 4], [3, 5]] as const;

function isBlank(cell: unknown): boolean {
  return cell == null || cell === "";
}

function identityText(cell: unknown): string | undefined {
  if (isBlank(cell)) return "";
  if (typeof cell === "string" && !isSheetErrorText(cell)) return cell.trim();
}

export function matchesNetTransaction(net: readonly unknown[], canonical: readonly unknown[], fixture = false): boolean {
  const id = canonical[11];
  if (typeof id !== "string" || !id || net[9] !== id ||
      (!fixture && !hasCategoryEmail(id, canonical[13]))) return false;

  // Split allocations retain source identity even when their amounts and categories differ.
  return Number.isInteger(net[0]) && net[0] === canonical[0] &&
    netTextColumns.every(([netColumn, canonicalColumn]) => {
      const text = identityText(net[netColumn]);
      return text !== undefined && text === identityText(canonical[canonicalColumn]);
    }) &&
    (isBlank(net[10]) || (typeof net[10] === "string" && net[10] === canonical[12])) &&
    (isBlank(net[11]) || hasCategoryEmail(id, net[11]));
}
