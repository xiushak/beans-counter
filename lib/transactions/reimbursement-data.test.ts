import assert from "node:assert/strict";
import test from "node:test";
import {
  creditHeader, readReimbursementOverrides, reimbursementTabDefinition, planReimbursementChange, reimbursementSnapshot, transactionReimbursement, type ReimbursementEditPayload,
  type ReimbursementFigures, type ReimbursementOverride,
} from "./reimbursement-data";

const id = "abc123abc123";
const linked: ReimbursementFigures = {
  originalMinor: 5000, expectedMinor: 3000, receivedMinor: 500, owedMinor: 2400, netMinor: 4400, status: "Partial",
};
const snapshot = reimbursementSnapshot(linked, 5000);
const payload: ReimbursementEditPayload = {
  transactionId: id, expectedRevision: "", expectedBalance: snapshot, expectedLinkedBalance: snapshot,
  expectedMinor: 3500, receivedMinor: 500,
};
const manual: ReimbursementOverride = { row: 2, revision: "manual-revision", expectedMinor: 3500, receivedMinor: 500 };

function clearing(visibleBalance: ReimbursementFigures, override: ReimbursementOverride, originalMinor: number): ReimbursementEditPayload {
  return {
    transactionId: id, expectedRevision: override.revision,
    expectedBalance: reimbursementSnapshot(visibleBalance, originalMinor),
    expectedLinkedBalance: reimbursementSnapshot(visibleBalance, originalMinor),
    expectedMinor: null, receivedMinor: 0,
  };
}

test("rejects an expected-only update after imported receipt or charge drift", () => {
  assert.equal(planReimbursementChange(5000, [{ ...linked, receivedMinor: 2500 }], undefined, payload).status, 409);
  assert.equal(planReimbursementChange(4500, [{ ...linked, originalMinor: 4500 }], undefined, payload).status, 409);
  assert.equal(planReimbursementChange(5000, [linked], { ...manual, expectedMinor: null, receivedMinor: 0 }, payload).status, 409);
  assert.deepEqual(planReimbursementChange(5000, [linked], undefined, payload), {
    before: snapshot, after: { ...snapshot, expectedMinor: 3500 },
  });
});

test("returns workbook derived values and permits clearing a stale override", () => {
  const smaller = { ...linked, originalMinor: 3000, expectedMinor: 2000, owedMinor: 1400, netMinor: 2450 };
  const detail = transactionReimbursement(id, 3000, [smaller], manual, true);
  assert.equal(detail.issue, "manual");
  assert.equal(detail.source, "workbook");
  assert.equal(detail.owedMinor, 1400);
  assert.equal(detail.netMinor, 2450);
  assert.equal(detail.canEdit, false);
  assert.equal(detail.canClear, true);
  const clear = clearing(smaller, manual, 3000);
  assert.equal(planReimbursementChange(3000, [smaller], manual, { ...clear, expectedMinor: 1500 }).status, 409);
  assert.deepEqual(planReimbursementChange(3000, [smaller], manual, clear), {
    before: reimbursementSnapshot(smaller, 3000), after: reimbursementSnapshot(smaller, 3000),
  });
});

test("binds the linked fallback while clearing a valid manual override", () => {
  const clear = { ...clearing(linked, manual, 5000), expectedBalance: reimbursementSnapshot(manual, 5000) };
  assert.equal(planReimbursementChange(5000, [{ ...linked, receivedMinor: 2500 }], manual, clear).status, 409);
  assert.equal(planReimbursementChange(5000, [], manual, clear).status, 409);
  assert.deepEqual(planReimbursementChange(5000, [linked], manual, clear), {
    before: reimbursementSnapshot(manual, 5000), after: snapshot,
  });
  assert.equal(planReimbursementChange(5000, [linked], undefined, { ...clearing(linked, manual, 5000), expectedRevision: "" }).status, 409);
});

test("blocks conflicting linked rows and preserves read-only workbook overpayments", () => {
  for (const rows of [[linked, linked], [{ ...linked, originalMinor: 3500 }], [null]]) {
    const detail = transactionReimbursement(id, 5000, rows, manual, true);
    assert.equal(detail.issue, "workbook");
    assert.equal(detail.expectedMinor, null);
    assert.equal(detail.canEdit, false);
    assert.equal(detail.canClear, false);
    assert.equal(planReimbursementChange(5000, rows, undefined, payload).status, 409);
  }
  const overpaid = { ...linked, receivedMinor: 5500, owedMinor: 0, netMinor: -500 };
  const detail = transactionReimbursement(id, 5000, [overpaid], undefined, true);
  assert.equal(detail.source, "workbook");
  assert.equal(detail.netMinor, -500);
  assert.equal(detail.canEdit, false);
  assert.equal(detail.canClear, false);
});

test("legacy overrides remain readable and a linked credit must be unique and explicitly removed", () => {
  const headers = reimbursementTabDefinition.headers;
  const row = [id, 3500, 500, manual.revision];
  assert.deepEqual(readReimbursementOverrides([headers, row]).get(id), manual);
  const creditId = "abcd1234abcd";
  const rows = [[...headers, creditHeader], [...row, creditId]];
  const entry = readReimbursementOverrides(rows).get(id);
  assert.equal(entry?.creditId, creditId);
  assert.throws(() => readReimbursementOverrides([...rows, ["abcdef123456", ...row.slice(1), creditId]]));
  const update = { ...payload, expectedBalance: reimbursementSnapshot(manual, 5000), expectedRevision: manual.revision };
  assert.equal(planReimbursementChange(5000, [linked], entry, update).status, 409);
  assert.equal(planReimbursementChange(5000, [linked], entry, { ...update, creditId: null }).error, undefined);
});

test("deleting tracking suppresses a linked payment even when the expected amount is unknown", () => {
  for (const expectedMinor of [null, 3000]) {
    const original = { ...linked, expectedMinor };
    const visible = reimbursementSnapshot(original, 5000);
    const remove = { ...payload, expectedBalance: visible, expectedLinkedBalance: visible,
      expectedMinor: null, receivedMinor: 0, deleted: true };
    assert.equal(planReimbursementChange(5000, [original], undefined, remove).after, null);
    const saved = readReimbursementOverrides([reimbursementTabDefinition.headers, [id, "Deleted", 0, "rev"]]).get(id);
    const detail = transactionReimbursement(id, 5000, [original], saved, true);
    assert.equal(detail.source, "none");
    assert.equal(detail.canClear, true);
    assert.equal(detail.linkedBalance?.receivedMinor, 500);
  }
});
