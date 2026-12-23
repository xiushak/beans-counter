import assert from "node:assert/strict";
import test from "node:test";
import { RECURRING_HEADERS, SCHEDULE_HEADERS } from "../planning/data";
import { accounts, directions, frequencies } from "../planning/schedule";
import { planningIssues } from "./compatibility";

test("settings flags stale forecast limits, missing schedule formulas and incomplete dropdowns", () => {
  const schedule = Array.from({ length: 195 }, () => Array<string>(22).fill(""));
  schedule[0] = [...SCHEDULE_HEADERS, "", ...RECURRING_HEADERS];
  schedule[1][8] = schedule[194][8] = schedule[1][11] = "=example()";
  const forecast = Array.from({ length: 60 }, () => ["Money in", "Money out"].map(direction =>
    '="' + direction + '"&' + [..."BCDEFH"].map(c => "'Bills & Subscriptions'!$" + c + "$7:$" + c + "$200").join("&")));
  const rules = Array.from({ length: 194 }, () => [directions, null, frequencies, null, accounts].map(options =>
    options ? { dataValidation: { strict: true, condition: { type: "ONE_OF_LIST",
      values: options.map(userEnteredValue => ({ userEnteredValue })) } } } : {}));
  assert.deepEqual(planningIssues(schedule, forecast, rules), []);
  schedule[194][8] = "";
  forecast[59][1] = forecast[59][1].replaceAll("$200", "$156");
  rules[5][2] = {};
  assert.equal(planningIssues(schedule, forecast, rules).length, 3);
});
