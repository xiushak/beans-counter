import assert from "node:assert/strict";
import { test } from "node:test";
import { updateTransactionDraft } from "./draft";

type Snapshot = { revision: string; memo: string; tags: string };
const savedValues = ({ memo, tags }: Snapshot) => ({ memo, tags });

test("transaction edits keep their original snapshot when another section refreshes", () => {
  const original = { revision: "old", memo: "Original memo", tags: "weekend" };
  const incoming = { revision: "new", memo: "Updated elsewhere", tags: "weekend" };
  const draft = updateTransactionDraft(undefined, original, { memo: "My draft", tags: "weekend" }, savedValues);
  const revised = updateTransactionDraft(draft, incoming, { memo: "My draft", tags: "travel" }, savedValues);

  assert.deepEqual(revised, { base: original, values: { memo: "My draft", tags: "travel" } });
});

test("returning to the draft's original values lets the next edit use the incoming snapshot", () => {
  const original = { revision: "old", memo: "Original memo", tags: "weekend" };
  const incoming = { revision: "new", memo: "Updated elsewhere", tags: "weekend" };
  const draft = updateTransactionDraft(undefined, original, { memo: "My draft", tags: "weekend" }, savedValues);
  const reverted = updateTransactionDraft(draft, incoming, savedValues(original), savedValues);

  assert.equal(reverted, undefined);
  assert.deepEqual(updateTransactionDraft(reverted, incoming, { ...savedValues(incoming), tags: "travel" }, savedValues), {
    base: incoming,
    values: { memo: "Updated elsewhere", tags: "travel" },
  });
});
