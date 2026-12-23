import assert from "node:assert/strict";
import test from "node:test";
import { dialogue, pickLine, type Scene } from "./dialogue";

test("each scene can select every complete reply, including line breaks", () => {
  for (const scene of Object.keys(dialogue) as Scene[]) {
    const replies = dialogue[scene];
    replies.forEach((reply, index) => {
      assert.ok(reply.trim());
      assert.equal(pickLine(scene, () => (index + 0.5) / replies.length), reply);
    });
  }
});

test("a previous line can be excluded without losing other replies", () => {
  assert.notEqual(pickLine("pet", () => 0, dialogue.pet[0]), dialogue.pet[0]);
});
