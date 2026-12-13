const SHEET_ERRORS = new Set(["#REF!", "#N/A", "#DIV/0!", "#VALUE!", "#NAME?", "#NUM!", "#NULL!", "#ERROR!"]);

export function isSheetErrorText(value: string): boolean {
  return SHEET_ERRORS.has(value.trim());
}
