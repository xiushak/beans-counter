import assert from "node:assert/strict";
import test from "node:test";
import { categoryRuleOptions, merchantRuleKey, merchantRuleHeaders, readMerchantRules } from "./merchant-rules";

test("reads subcategories that extend beyond the main category table", () => {
  const rows: unknown[][] = Array.from({ length: 20 }, () => []);
  rows[0] = ["Spending Category", "", "", "", "Shopping subcategory", "", "", "Spending Category", "Subcategory"];
  rows[1] = ["Shopping", "", "", "", "Clothing"];
  rows[2] = ["Home", "", "", "", "", "", "", "Home", "Furniture"];
  rows[19] = ["Transaction tabs", "Sheet ID", "", "", "Household supplies"];
  assert.deepEqual(categoryRuleOptions(rows), [
    { category: "Shopping", subcategories: ["Clothing", "Household supplies"] },
    { category: "Home", subcategories: ["Furniture"] },
  ]);
  assert.equal(merchantRuleKey("  Example  Shop "), merchantRuleKey("example shop"));
});

test("combines additional categories and subcategories with the existing workbook choices", () => {
  const base = [
    ["Spending Category", "", "", "", "Shopping subcategory", "", "", "Spending Category", "Subcategory"],
    ["Shopping", "", "", "", "Clothing"],
  ];
  const additions = [
    ["Additional category", "Subcategory parent", "Additional subcategory"],
    ["Pets", "Shopping", "Books"],
    ["", "Pets", "Vet"],
    ["", "Unknown parent", "Ignored"],
  ];
  assert.deepEqual(categoryRuleOptions(base, additions), [
    { category: "Shopping", subcategories: ["Clothing", "Books"] },
    { category: "Pets", subcategories: ["Vet"] },
  ]);
});

test("merchant rule snapshots retain workbook positions across cleared rows", () => {
  assert.deepEqual(readMerchantRules([
    merchantRuleHeaders,
    ["Cafe", "Food", "Coffee", true],
    ["", "", "", false],
    ["Market", "Groceries"],
  ]), [
    { row: 7, merchant: "Cafe", category: "Food", subcategory: "Coffee", enabled: true },
    { row: 9, merchant: "Market", category: "Groceries", subcategory: "", enabled: false },
  ]);
});
