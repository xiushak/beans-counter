import assert from "node:assert/strict";
import test from "node:test";
import {
  categoryIdentityHeaders, categoryOverrideHeaders, hasCategoryEmail, hasCategoryOverrideFormula,
  hasUniqueCategoryIdentity, readCategoryOverride, wrapCategoryFormula,
} from "./category-overrides";

const id = "abc123abc123";
const mail = "https://mail.google.com/mail/u/?authuser=example.test#all/" + id;

test("category overrides require a unique transaction with a matching Gmail reference", () => {
  assert(hasCategoryEmail(id, mail));
  assert(!hasCategoryEmail(id, "https://example.test/mail/u/#all/" + id));
  assert(!hasCategoryEmail("2026-12:7", mail));
  assert(!hasCategoryEmail(id, mail + "0"));
  const row = [id, "2026-12", mail];
  assert(hasUniqueCategoryIdentity([categoryIdentityHeaders, row], id));
  assert(!hasUniqueCategoryIdentity([categoryIdentityHeaders, row, row], id));
});

test("one-off category storage preserves revision even when returning to the usual category", () => {
  const saved = [id, "", "", "revision"];
  assert.deepEqual(readCategoryOverride([categoryOverrideHeaders, saved], id),
    { number: 2, category: "", subcategory: "", revision: "revision" });
  assert.equal(readCategoryOverride([categoryOverrideHeaders, saved, saved], id), null);
  assert.equal(readCategoryOverride([categoryOverrideHeaders, [id, "", "Invalid", "revision"]], id), null);
  assert.equal(readCategoryOverride([["Other headers"]], id), null);
});

test("the override formula wraps only the expected original normalization", () => {
  const base = '=LET(raw,FILTER(A6:Q4000,A6:A4000<>""),keys,MAP(gmail,tabs,lines,LAMBDA(g,t,n,g)),HSTACK(CHOOSECOLS(raw,1,2,3,4,5,6,7,8),cats,subs,keys))';
  const wrapped = wrapCategoryFormula(base);
  assert(wrapped?.startsWith("=LET(beans_rows," + base.slice(1)));
  assert(hasCategoryOverrideFormula(wrapped ?? ""));
  assert.equal(wrapCategoryFormula(wrapped ?? ""), null);
  assert.equal(wrapCategoryFormula("=A6"), null);
});
