import assert from "node:assert/strict";
import test from "node:test";
import { classicCollection, type SubscriptionEggId } from "./easter-eggs/registry";
import { listenForShortcuts } from "./easter-eggs/shortcuts";
import { canUnwind, countPets, nextDelivery, type Delivery, officeCollection, officeTiming } from "./subscriptions/procedures";
import { motionAllowed } from "./shared/motion";

test("forbidden deliveries start with tuna and wrap after yogurt", () => {
  let delivery: Delivery | null = null;
  for (const expected of ["tuna", "egg", "yogurt", "tuna"]) {
    delivery = nextDelivery(delivery);
    assert.equal(delivery, expected);
  }
});

test("the department menu and keyboard reach the same local performances and clean up on exit", async t => {
  class Target extends EventTarget {
    editing = false;
    closest() { return this.editing; }
  }
  const browser = new Target();
  const page = Object.assign(new EventTarget(), {
    hidden: false, dialog: false, activeElement: browser,
    querySelector() { return this.dialog; },
  });
  Object.assign(globalThis, { window: browser, document: page, HTMLElement: Target });
  t.after(() => {
    for (const name of ["window", "document", "HTMLElement"]) Reflect.deleteProperty(globalThis, name);
  });
  const calls: SubscriptionEggId[] = [];
  const office = officeCollection(id => calls.push(id));
  const stop = listenForShortcuts(office, () => {});
  function type(keys: string) {
    for (const key of keys) browser.dispatchEvent(Object.assign(new Event("keydown"), { key }));
  }

  assert.deepEqual(office.entries.map(item => item.shortcut), ["nine", "audit", "yarn", "tuna", "calendar"]);
  for (const item of office.entries) {
    office.dispatch(item.id);
    type(item.shortcut);
    await Promise.resolve();
    assert.deepEqual(calls.splice(0), [item.id, item.id]);
    assert.ok(!classicCollection.entries.some(other => other.name === item.name));
  }
  assert.equal(classicCollection.entries.find(item => item.shortcut === "tuna")?.name, "Tuna");

  browser.editing = true;
  type("nine");
  browser.editing = false;
  page.dialog = true;
  type("audit");
  page.dialog = false;
  type("catnip");
  type("ya");
  browser.dispatchEvent(new Event("blur"));
  type("rn");
  await Promise.resolve();
  assert.deepEqual(calls, []);
  type("tuna");
  stop();
  type("calendar");
  await Promise.resolve();
  assert.deepEqual(calls, []);
});

test("nine quick pets unlock a fresh membership, slow pets expire", () => {
  const pet = countPets();
  assert.equal(pet(0), false);
  for (let n = 1; n <= 9; n++) assert.equal(pet(officeTiming.tapWindowMs + n), n === 9);
  assert.equal(pet(officeTiming.tapWindowMs + 10), false);
});

test("automatic yarn observes a shared cooldown and motion restrictions", () => {
  assert.equal(canUnwind(100, 0, 0), false);
  assert.equal(canUnwind(officeTiming.yarnCooldownMs, 0, 0), true);
  assert.equal(canUnwind(officeTiming.yarnCooldownMs, 0, 1), false);
  assert.equal(motionAllowed(false, true), false);
  assert.equal(motionAllowed(true, false), false);
});
