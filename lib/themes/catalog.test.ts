import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { defaultTheme, findTheme, resolveArtwork, themes } from "./catalog";

test("theme IDs are unique and unknown preferences fall back to Default", () => {
  assert.equal(findTheme(null), defaultTheme);
  assert.equal(findTheme("removed/theme"), defaultTheme);
  for (const theme of themes) {
    assert.match(theme.id, /^[a-z][a-z0-9-]*$/);
    assert.equal(findTheme(theme.id), theme);
  }
});

test("a partial theme inherits all other artwork", () => {
  assert.deepEqual(resolveArtwork("sample", { logo: "mark.png" }), {
    ...defaultTheme.art,
    logo: "/themes/sample/mark.png",
  });
});

test("every registered artwork URL has a local asset", () => {
  for (const theme of themes) {
    for (const url of Object.values(theme.art)) {
      assert.ok(existsSync(join("public", url)), url);
    }
  }
});
