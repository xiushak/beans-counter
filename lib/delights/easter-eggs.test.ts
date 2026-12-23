import assert from "node:assert/strict";
import test from "node:test";
import { easterEggs, CATNIP_VISUALS, effectDuration, EGG_TIMING, type EasterEggId } from "./easter-eggs/registry";
import { initialShortcutState, recognizeShortcut, shouldIgnoreShortcut, type ShortcutKey } from "./easter-eggs/shortcuts";
import { withinLongPressTravel, isLongPress } from "./easter-eggs/long-press";
import { makeRainParticles } from "./easter-eggs/particles";

function typeSequence(input: string, gap = 100, at = 1000) {
  let state = initialShortcutState;
  const effects: EasterEggId[] = [];
  for (const key of input) {
    const next = recognizeShortcut(state, key, at);
    state = next.state;
    if (next.effect) effects.push(next.effect);
    at += gap;
  }
  return { state, effects };
}

test("every registered shortcut is unique and recognized case-insensitively", () => {
  assert.equal(new Set(easterEggs.map(egg => egg.id)).size, easterEggs.length);
  assert.equal(new Set(easterEggs.map(egg => egg.shortcut)).size, easterEggs.length);
  assert.equal(easterEggs.length, 10);
  for (const egg of easterEggs) {
    const result = typeSequence(egg.shortcut.toUpperCase());
    assert.deepEqual(result.effects, [egg.id]);
    assert.deepEqual(result.state, initialShortcutState);
  }
});

test("the BB shortcut honors the exact existing 400ms window", () => {
  assert.deepEqual(typeSequence("BB", 400).effects, ["bb"]);
  assert.deepEqual(typeSequence("bb", 401).effects, []);
  assert.deepEqual(typeSequence("bbbb", 200).effects, ["bb", "bb"]);
});

test("longer shortcuts starting with B use the normal typing timeout", () => {
  assert.deepEqual(typeSequence("beans", 850).effects, ["beans"]);
  assert.deepEqual(typeSequence("boop", EGG_TIMING.typingTimeoutMs).effects, ["boop"]);
  assert.deepEqual(typeSequence("loaf", EGG_TIMING.typingTimeoutMs + 1).effects, []);
});

test("unknown keys, invalid timestamps and partial sequences reset cleanly", () => {
  const first = recognizeShortcut(initialShortcutState, "m", 500);
  const reset = recognizeShortcut(first.state, "Enter", 550);
  assert.deepEqual(reset.state, initialShortcutState);
  assert.equal(recognizeShortcut(first.state, "e", 499).effect, undefined);
  assert.deepEqual(typeSequence("m!meow").effects, ["meow"]);
  assert.deepEqual(typeSequence("xpspsps").effects, ["pspsps"]);
  const maxLength = Math.max(...easterEggs.map(egg => egg.shortcut.length));
  assert.ok(typeSequence("ps".repeat(100)).state.buffer.length <= maxLength);
});

test("input, form/dialog, repeat, composition and modifier keys are ignored", () => {
  const key: ShortcutKey = { key: "b", repeat: false, isComposing: false, altKey: false, ctrlKey: false, metaKey: false, shiftKey: false, defaultPrevented: false };
  assert.equal(shouldIgnoreShortcut(key, false, false), false);
  assert.equal(shouldIgnoreShortcut(key, true, false), true);
  assert.equal(shouldIgnoreShortcut(key, false, true), true);
  for (const flag of ["repeat", "isComposing", "altKey", "ctrlKey", "metaKey", "shiftKey", "defaultPrevented"] as const) {
    assert.equal(shouldIgnoreShortcut({ ...key, [flag]: true }, false, false), true);
  }
});

test("long press requires 650ms and remains within the circular travel threshold", () => {
  const start = { x: 10, y: 20 };
  assert.equal(isLongPress(100, 749, start, start), false);
  assert.equal(isLongPress(100, 750, start, start), true);
  assert.equal(withinLongPressTravel(start, { x: 22, y: 20 }), true);
  assert.equal(withinLongPressTravel(start, { x: 22, y: 21 }), false);
  assert.equal(isLongPress(100, 900, start, { x: 25, y: 25 }), false);
});

test("rain particles are deterministic, finite and capped", () => {
  const first = makeRainParticles(() => .5, 1000);
  assert.equal(first.length, EGG_TIMING.beanCount);
  assert.deepEqual(first, makeRainParticles(() => .5));
  assert.equal(makeRainParticles(() => 0, -1).length, 0);
  assert.equal(makeRainParticles(() => .5, 7).length, 7);
  for (const particle of first) {
    assert.ok(particle.size >= 10 && particle.size <= 24);
    assert.ok(particle.delay + particle.duration < 3400);
    assert.ok(particle.left >= 3 && particle.left <= 97);
  }
});

test("catnip lasts five seconds and plays exactly one zoomies and one bean rain", () => {
  assert.equal(effectDuration("catnip"), 5000);
  assert.deepEqual(CATNIP_VISUALS, ["zoomies", "beans"]);
  for (const id of CATNIP_VISUALS) assert.ok(effectDuration(id) <= effectDuration("catnip"));
});
