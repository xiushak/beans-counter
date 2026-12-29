import assert from "node:assert/strict";
import test from "node:test";
import { defaults, landing, pageSize, parsePreferences } from "./display";

test("existing browser preferences gain safe defaults", () => {
  assert.deepEqual(parsePreferences('{"percent":0,"zone":"UTC"}'), { ...defaults, percent: 0, zone: "UTC" });
  assert.deepEqual(parsePreferences("bad"), defaults);
  assert.deepEqual(parsePreferences('{"order":["card","card"],"limit":-1,"hidden":["invalid"]}'), defaults);
});

test("server cookies only accept supported page sizes and local destinations", () => {
  assert.equal(landing("//example.org"), "/");
  assert.equal(landing("/transactions"), "/transactions");
  assert.equal(pageSize("1000"), 30);
  assert.equal(pageSize("50"), 50);
});

test("adding budgets preserves custom order, hidden panels and density", () => {
  const order = ["checking", "card", "category", "insights", "summary", "transactions"];
  const key = "a".repeat(43);
  const saved = parsePreferences(JSON.stringify({ order, compact: true, hidden: ["card"], hiddenTransactions: [key, "invalid"] }));
  assert.deepEqual(saved.order, [...order, "budgets"]);
  assert.deepEqual(saved.hidden, ["card"]);
  assert.equal(saved.compact, true);
  assert.deepEqual(saved.hiddenTransactions, [key]);
});
