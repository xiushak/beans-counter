import assert from "node:assert/strict";
import test from "node:test";
import { compareStatement } from "./statement";

const header = "Transaction Date,Post Date,Description,Category,Type,Amount,Memo,Reference\r\n";
const line = '12/31/2026,01/02/2027,"Store, ""A""",Shopping,Sale,-10.00,,';
const entry = {
  date: "2026-12-31",
  cents: 1000,
  ending: "1234",
  merchant: "Test",
  refs: ["a"],
  authorization: true,
};
const compare = (body: string, ledger = [entry]) =>
  compareStatement(header + body, ledger, "1234", "2027-01-01", "2027-01-31");

test("posting period crosses year, signed purchase date and selected card control matching", () => {
  const result = compare(line + "\n" + line.replace("01/02", "02/02"), [
    entry,
    { ...entry, ending: "4321" },
    { ...entry, date: "2027-01-31" },
  ]);
  assert.equal(result.matched, 1);
  assert.equal(result.authorizations.length, 1);
  assert.deepEqual(compare(line.replace("-10.00", "10.00")).missing, [2]);
  assert.throws(() => compare(line.replace("10.00", "10.001")));
  assert.throws(() => compare(line.replace("01/02", "02/30")));
});
test("ties require references and duplicate rows cannot consume the same entry", () => {
  const ledger = [entry, { ...entry, refs: ["b"] }];
  assert.deepEqual(compare(line, ledger).ambiguous, [2]);
  assert.equal(compare(line + "a\n" + line, ledger).matched, 2);
  assert.equal(compare(line + "a\n" + line + "a").duplicates.length, 1);
  assert.deepEqual(compare(line + "\n" + line).ambiguous, [2, 3]);
  assert.deepEqual(compare(line + "wrong").ambiguous, [2]);
});

test("one entry with two alert references cannot match either competing statement row", () => {
  for (const [a,b] of [["pending", "posted"], ["posted", "pending"]]) {
    const result = compare(line + a + "\n" + line + b, [{ ...entry, refs: ["posted", "pending"] }]);
    assert.equal(result.matched, 0);
    assert.deepEqual(result.ambiguous, [2, 3]);
    assert.equal(result.duplicates.length, 1);
  }
  const duplicateReference = compare(line + "a", [entry, { ...entry, cents: 2500 }]);
  assert.deepEqual(duplicateReference.ambiguous, [2]);
  const otherDay = compare(line + "a\n" + line + "b", [entry, { ...entry, refs: ["b"] }]);
  assert.equal(otherDay.matched, 2);
});
