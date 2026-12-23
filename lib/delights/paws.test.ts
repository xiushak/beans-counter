import test from "node:test";
import assert from "node:assert/strict";
import {
  advanceBean, beanIsSettled, beanLifecycle, beanRadius,
  launchBean, makeBatPlan, newBean, randomLaunch,
} from "./paws/bean-physics";
import { pawConfig } from "./paws/paw-config";
import { chooseDoubleTrouble, chooseElusiveTail, chooseOverloadLeft, recordPawTrigger, type TriggerHistory } from "./paws/triggers";

test("launch speed, angle and spin are variable and point into their card edge", () => {
  const slow = randomLaunch(0, () => 0);
  const fast = randomLaunch(0, () => 0.99);
  assert.ok(slow.vy > 0 && fast.vy > 0);
  assert.ok(slow.vx > 0 && fast.vx < 0);
  assert.ok(Math.hypot(fast.vx, fast.vy) > Math.hypot(slow.vx, slow.vy));
  assert.notEqual(slow.spin, fast.spin);
});

test("beans rebound from a wall with less energy", () => {
  const bounds = { width: 320, height: 180 };
  const start = launchBean(newBean({ x: 309, y: 40 }), { vx: 300, vy: 0, spin: 400 });
  const next = advanceBean(start, bounds, 1 / 60);
  assert.ok(next.vx < 0);
  assert.ok(Math.abs(next.vx) < Math.abs(start.vx));
  assert.ok(next.x <= bounds.width - beanRadius(bounds));
  assert.notEqual(next.angle, start.angle);
});

test("gravity, bounce, friction and settling remain in narrow card bounds", () => {
  const bounds = { width: 172, height: 116 };
  const radius = beanRadius(bounds);
  let bean = launchBean(newBean({ x: 55, y: 30 }), { vx: 236, vy: -60, spin: 700 });
  let bounced = false;
  let lastVY = bean.vy;
  for (let i = 0; i < 360; i++) {
    bean = advanceBean(bean, bounds, 1 / 60);
    assert.ok(bean.x >= radius && bean.x <= bounds.width - radius);
    assert.ok(bean.y >= radius && bean.y <= bounds.height - radius);
    if (lastVY > 50 && bean.vy < 0) bounced = true;
    lastVY = bean.vy;
  }
  assert.equal(bounced, true);
  assert.ok(beanIsSettled(bean));
  assert.equal(bean.y, bounds.height - radius);
});

test("particle lifecycle holds a settled bean, fades it then signals disposal", () => {
  const timing = pawConfig.animation;
  const fade = 2 + timing.settleSeconds;
  assert.equal(beanLifecycle(2, 1, 2).opacity, 1);
  const half = beanLifecycle(fade + timing.fadeSeconds / 2, 1, 2);
  assert.ok(Math.abs(half.opacity - 0.5) < 1e-8);
  assert.equal(half.complete, false);
  assert.equal(beanLifecycle(fade + timing.fadeSeconds + 1, 1, 2).complete, true);
  assert.equal(beanLifecycle(100, 1).complete, true); // hard cap for unsettled trajectories
});

test("double trouble aims the first bat toward an opposing or complementary edge and relaunches same bean", () => {
  for (const bounds of [{ width: 320, height: 170 }, { width: 980, height: 220 }]) {
    for (const value of [0.05, 0.3, 0.55, 0.8]) {
      const plan = makeBatPlan(bounds, true, () => value);
      assert.ok(plan.second);
      assert.notEqual(plan.second.edge, plan.first.edge);
      const one = launchBean(newBean(plan.first.point), plan.launch);
      const arriving = advanceBean(one, bounds, pawConfig.animation.secondStrikeDelay);
      const actualReach = Math.hypot(arriving.x - plan.second.point.x, arriving.y - plan.second.point.y);
      assert.ok(actualReach < 55, "second foreleg can reach the ball after first impulse");
      const two = launchBean(arriving, randomLaunch(plan.second.edge, () => 0.55));
      assert.equal(two.x, arriving.x);
      assert.equal(two.y, arriving.y);
      assert.equal(two.angle, arriving.angle);
      const after = advanceBean(two, bounds, 0.08);
      assert.notDeepEqual({ x: two.x, y: two.y }, { x: after.x, y: after.y });
    }
  }
  assert.equal(makeBatPlan({ width: 320, height: 170 }, false, () => 0.2).second, undefined);
});

test("probabilities can be overridden for deterministic tests", () => {
  assert.equal(chooseDoubleTrouble(() => 0.09, 0.1), true);
  assert.equal(chooseDoubleTrouble(() => 0.1, 0.1), false);
  assert.equal(chooseElusiveTail(() => 0.01, 0.02), true);
  assert.equal(chooseElusiveTail(() => 0.99, 0.02), false);
});

test("overload counts only manual launches inside the configured window, with a cooldown", () => {
  let history: TriggerHistory = { recent: [] };
  const config = { threshold: 10, window: 3_000, cooldown: 12_000 };
  for (let i = 0; i < 10; i++) {
    const automatic = recordPawTrigger(history, i * 100, true, config);
    assert.equal(automatic.overload, false);
    assert.equal(automatic.history, history);
    const result = recordPawTrigger(history, i * 100, false, config);
    history = result.history;
    assert.equal(result.overload, i === 9);
  }
  assert.deepEqual(history.recent, []);
  assert.equal(history.lastOverload, 900);
  for (let i = 0; i < 15; i++) {
    const result = recordPawTrigger(history, 1_000 + i * 100, false, config);
    history = result.history;
    assert.equal(result.overload, false);
    assert.ok(history.recent.length <= config.threshold);
  }
  for (let i = 0; i < 10; i++) {
    const result = recordPawTrigger(history, 15_000 + i * 100, false, config);
    history = result.history;
    assert.equal(result.overload, i === 9);
  }
  const expired = recordPawTrigger({ recent: [0, 1, 2, 3, 4, 5, 6, 7, 8] }, 4_000, false, config);
  assert.equal(expired.overload, false);
  assert.deepEqual(expired.history.recent, [4_000]);
});

test("surprise overload peeks vary across the bottom without overflowing the card", () => {
  const positions = [0, 0.25, 0.5, 0.75, 0.999].map(value => chooseOverloadLeft(() => value));
  assert.equal(new Set(positions).size, positions.length);
  for (const left of positions) {
    assert.ok(left >= 0 && left + 39 <= 100);
    assert.ok(left < 50);
  }
});
