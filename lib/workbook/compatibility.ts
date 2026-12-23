import { RECURRING_HEADERS, SCHEDULE_HEADERS } from "../planning/data";
import { accounts, directions, frequencies } from "../planning/schedule";
import { dismissalTab, linkTab } from "../planning/subscriptions";
import { refundHeaders } from "../transactions/refund-links";
import { readGridRows, readSheetValues, workbookTabs, type WorkbookWriteAccess } from "./sheets";

type Rules = Awaited<ReturnType<typeof readGridRows>>;
type Rows = readonly (readonly unknown[])[];

export function planningIssues(schedule: Rows, forecast: Rows, rules: Rules) {
  const issues: string[] = [];
  if (!SCHEDULE_HEADERS.every((v, i) => schedule[0]?.[i] === v) ||
      !RECURRING_HEADERS.every((v, i) => schedule[0]?.[i + 11] === v)) {
    issues.push("Check schedule and detection headers in Bills & Subscriptions row 6.");
  }
  if (![1, 194].every(i => String(schedule[i]?.[8]).startsWith("=")) ||
      !String(schedule[1]?.[11]).startsWith("=")) {
    issues.push("Check the detection formula in L7 and status formulas in I7 and I200.");
  }
  const columns = [directions, null, frequencies, null, accounts] as const;
  if (rules.length !== 194 || rules.some(row => columns.some((choices, i) => {
    if (!choices) return false;
    const rule = row[i]?.dataValidation;
    const values = rule?.condition?.values?.map(v => v.userEnteredValue);
    return !rule?.strict || rule.condition?.type !== "ONE_OF_LIST" ||
      values?.length !== choices.length || choices.some(value => !values.includes(value));
  }))) issues.push("Check direction, frequency and account dropdowns in schedule rows 7–200.");

  if (forecast.length !== 60 || forecast.some(row => ["Money in", "Money out"].some((direction, i) => {
    const formula = String(row[i]).replaceAll("$", "");
    return !formula.includes('"' + direction + '"') ||
      !"BCDEFH".split("").every(col => formula.includes("'Bills & Subscriptions'!" + col + "7:" + col + "200"));
  }))) issues.push("Check that Checking Cash Flow B7:C66 includes schedule rows 7–200.");
  return issues;
}

export async function checkPlanningSetup(access: WorkbookWriteAccess) {
  try {
    const tabs = await workbookTabs(access);
    const has = (name: string) => tabs.some(tab => tab.title === name);
    const links = [
      { name: dismissalTab.title, range: "A1:B1", headers: dismissalTab.headers },
      { name: linkTab.title, range: "A1:C1", headers: linkTab.headers },
      { name: "Refund Links", range: "A1:H1", headers: refundHeaders },
    ];
    const present = links.filter(link => has(link.name));
    const [[schedule, forecast, ...headers], rules] = await Promise.all([
      readSheetValues(access, ["'Bills & Subscriptions'!A6:V200", "'Checking Cash Flow'!B7:C66",
        ...present.map(link => "'" + link.name + "'!" + link.range)], "FORMULA"),
      readGridRows(access, "'Bills & Subscriptions'!B7:F200", "dataValidation"),
    ]);
    const issues = planningIssues(schedule, forecast, rules);
    if (!has(dismissalTab.title)) issues.push("Prepare edit tabs to enable recurring charge dismissals.");
    if (!has(linkTab.title)) issues.push("Prepare edit tabs to enable subscription links.");
    present.forEach((link, i) => {
      if (!link.headers.every((v, j) => headers[i][0]?.[j] === v)) issues.push("Check headers in " + link.name + ".");
    });
    return issues;
  } catch {
    return ["Could not check subscription and forecast setup. Verify tab names and reload Settings."];
  }
}
