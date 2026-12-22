export const categoryOverrideTab = "Transaction Categories";
export const categoryOverrideHeaders = ["Transaction ID", "Category", "Subcategory", "Revision"] as const;
export const categoryOverrideRange = "'Transaction Categories'!A1:D5001";
export const categoryIdentityRange = "'Budget Data'!AS5:AU4000";
export const categoryIdentityHeaders = ["Transaction ID", "Monthly tab", "Email"] as const;
export const categoryFormulaRange = "'Budget Data'!AH6";
const formulaPrefix = "=LET(beans_rows,";
const gmailPath = /^\/mail(?:\/u(?:\/\d+)?)?\/$/;

export type CategorySelection = { category: string; subcategory: string };
export type CategoryOverride = CategorySelection & { revision: string };

export function isCategoryTransactionId(value: unknown): value is string {
  return typeof value === "string" && /^[a-f0-9]{12,32}$/.test(value);
}

export function hasCategoryEmail(id: unknown, email: unknown): id is string {
  if (!isCategoryTransactionId(id) || typeof email !== "string") return false;
  try {
    const url = new URL(email);
    return url.origin === "https://mail.google.com" && !url.username && !url.password &&
      gmailPath.test(url.pathname) && (url.hash === `#all/${id}` || url.hash === `#inbox/${id}`);
  } catch {
    return false;
  }
}

export function transactionIdFromEmail(email: unknown) {
  if (typeof email !== "string") return undefined;
  const id = email.slice(email.lastIndexOf("/") + 1);
  return hasCategoryEmail(id, email) ? id : undefined;
}

type Rows = readonly (readonly unknown[])[];

export function hasUniqueCategoryIdentity(rows: Rows, id: string): boolean {
  if (!categoryIdentityHeaders.every((header, index) => rows[0]?.[index] === header)) return false;
  const matches = rows.slice(1).filter(([value]) => value === id);
  return matches.length === 1 && hasCategoryEmail(id, matches[0][2]);
}

export function readCategoryOverride(rows: Rows, id: string) {
  if (!categoryOverrideHeaders.every((header, index) => rows[0]?.[index] === header)) return null;
  const matches = rows.flatMap((row, index) => row[0] === id ? [{ row, number: index + 1 }] : []);
  if (matches.length > 1) return null;
  const match = matches[0];
  if (!match) return { number: 0, category: "", subcategory: "", revision: "" };
  const [, category = "", subcategory = "", revision] = match.row;
  if (typeof category !== "string" || typeof subcategory !== "string" || typeof revision !== "string" || !revision ||
      (!category && subcategory)) return null;
  return { number: match.number, category, subcategory, revision };
}

export function hasCategoryOverrideFormula(formula: string): boolean {
  return formula.startsWith(formulaPrefix) && formula.includes("'Transaction Categories'!A2:C5001");
}

export function wrapCategoryFormula(formula: string): string | null {
  // Keep the existing normalization and merchant rules intact inside the wrapper.
  if (!formula.startsWith('=LET(raw,FILTER(A6:Q4000,A6:A4000<>"")') ||
      !formula.includes("keys,MAP(gmail,tabs,lines") || !formula.includes("HSTACK(CHOOSECOLS(raw,1,2,3,4,5,6,7,8),cats,subs,")) return null;

  return [
    formulaPrefix + formula.slice(1),
    'beans_keys,CHOOSECOLS(beans_rows,12)',
    'beans_saved,IFNA(FILTER(\'Transaction Categories\'!A2:C5001,\'Transaction Categories\'!A2:A5001<>"",\'Transaction Categories\'!B2:B5001<>""),{"","",""})',
    'beans_ids,CHOOSECOLS(beans_saved,1)',
    // Do the uniqueness checks only for IDs that have a saved override.
    'beans_hits,MAP(beans_keys,CHOOSECOLS(beans_rows,14),LAMBDA(key,mail,LET(hit,IFNA(XMATCH(key,beans_ids,0),0),IF(hit=0,0,IF(AND(REGEXMATCH(TO_TEXT(key),"^[a-f0-9]{12,32}$"),REGEXMATCH(TO_TEXT(mail),"^https://mail[.]google[.]com/mail/"),RIGHT(TO_TEXT(mail),LEN(key)+1)="/"&key,COUNTIF(beans_keys,key)=1,COUNTIF(beans_ids,key)=1),hit,0)))))',
    'beans_cats,MAP(beans_hits,CHOOSECOLS(beans_rows,9),LAMBDA(hit,original,IF(hit=0,original,INDEX(beans_saved,hit,2))))',
    'beans_subs,MAP(beans_hits,CHOOSECOLS(beans_rows,10),LAMBDA(hit,original,IF(hit=0,original,TO_TEXT(INDEX(beans_saved,hit,3)))))',
    'HSTACK(CHOOSECOLS(beans_rows,1,2,3,4,5,6,7,8),beans_cats,beans_subs,CHOOSECOLS(beans_rows,11,12,13,14,15,16)))',
  ].join(",");
}
