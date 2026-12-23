import { pawConfig } from "./paw-config";

export type Random = () => number;
export type Point = { x: number; y: number };
export type Bounds = { width: number; height: number };
export type Edge = 0 | 1 | 2 | 3;
export type Strike = { edge: Edge; point: Point };
export type Bean = Point & {
  vx: number;
  vy: number;
  angle: number;
  spin: number;
  grounded: boolean;
};
export type Launch = Pick<Bean, "vx" | "vy" | "spin">;
export type BatPlan = { first: Strike; second?: Strike; launch: Launch };

const physics = pawConfig.physics;
const timing = pawConfig.animation;
const normals: readonly Point[] = [
  { x: 0, y: 1 },
  { x: -1, y: 0 },
  { x: 0, y: -1 },
  { x: 1, y: 0 },
];
const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n));
const approachZero = (n: number, amount: number) => Math.sign(n) * Math.max(0, Math.abs(n) - amount);

export function inwardNormal(edge: Edge): Point {
  return normals[edge];
}

export function beanRadius(bounds: Bounds): number {
  return Math.max(0, Math.min(physics.radius, bounds.width / 2, bounds.height / 2));
}

// A paw strikes ~one foreleg length inside an edge, at a mobile-safe location.
function strikePoint(bounds: Bounds, edge: Edge, random: Random, anchor?: Point): Point {
  const width = bounds.width;
  const height = bounds.height;
  const horizontal = edge === 0 || edge === 2;
  const long = horizontal ? width : height;
  const short = horizontal ? height : width;
  const margin = Math.min(38, long / 3);
  const reach = Math.min(short / 2, 28 + random() * 16);
  const anchorAlong = anchor ? (horizontal ? anchor.x : anchor.y) : undefined;
  const along = clamp(
    anchorAlong === undefined
      ? margin + random() * (long - margin * 2)
      : anchorAlong + (random() - 0.5) * Math.min(190, long * 0.45),
    margin,
    long - margin,
  );
  if (edge === 0) return { x: along, y: reach };
  if (edge === 1) return { x: width - reach, y: along };
  if (edge === 2) return { x: along, y: height - reach };
  return { x: reach, y: along };
}

export function randomLaunch(edge: Edge, random: Random = Math.random): Launch {
  const normal = inwardNormal(edge);
  const angle = (random() * 2 - 1) * physics.maxLaunchAngle;
  const speed = physics.minLaunchSpeed + random() * (physics.maxLaunchSpeed - physics.minLaunchSpeed);
  return {
    vx: speed * (normal.x * Math.cos(angle) - normal.y * Math.sin(angle)),
    vy: speed * (normal.x * Math.sin(angle) + normal.y * Math.cos(angle)),
    spin: (random() < 0.5 ? -1 : 1) * (250 + random() * 400),
  };
}

function complementaryEdge(bounds: Bounds, first: Strike): Edge {
  // Opposite edges work on a portrait-ish/mobile card. On a wide card,
  // a perpendicular edge makes a physically reachable second strike.
  const oppositeDistance = first.edge % 2 === 0 ? bounds.height : bounds.width;
  if (oppositeDistance <= 420) return ((first.edge + 2) % 4) as Edge;
  if (first.edge % 2 === 0) return first.point.x < bounds.width / 2 ? 3 : 1;
  return first.point.y < bounds.height / 2 ? 0 : 2;
}

export function makeBatPlan(bounds: Bounds, doubleTrouble: boolean, random: Random = Math.random): BatPlan {
  const edge = Math.floor(random() * 4) as Edge;
  const first = { edge, point: strikePoint(bounds, edge, random) };
  if (!doubleTrouble) return { first, launch: randomLaunch(edge, random) };
  const nextEdge = complementaryEdge(bounds, first);
  const second = { edge: nextEdge, point: strikePoint(bounds, nextEdge, random, first.point) };
  const flight = timing.secondStrikeDelay;
  // Solve for a ballistic arrival at the second paw. The second impulse is
  // applied to the very same bean, not a copied particle.
  return {
    first,
    second,
    launch: {
      vx: (second.point.x - first.point.x) / flight,
      vy: (second.point.y - first.point.y) / flight - physics.gravity * flight / 2,
      spin: randomLaunch(edge, random).spin,
    },
  };
}

export function newBean(point: Point, angle = 0): Bean {
  return { ...point, vx: 0, vy: 0, angle, spin: 0, grounded: false };
}

export function launchBean(bean: Bean, launch: Launch): Bean {
  return { ...bean, ...launch, grounded: false };
}

function step(bean: Bean, bounds: Bounds, dt: number): Bean {
  const radius = beanRadius(bounds);
  const right = Math.max(radius, bounds.width - radius);
  const floor = Math.max(radius, bounds.height - radius);
  const next = { ...bean };
  const drag = Math.exp(-physics.airDrag * dt);

  if (next.grounded && next.y >= floor - 0.5 && next.vy >= 0) {
    next.y = floor;
    next.vy = 0;
    next.vx = approachZero(next.vx, physics.groundFriction * dt);
    if (Math.abs(next.vx) < physics.groundSleepSpeed) next.vx = 0;
    next.spin = next.vx / Math.max(1, radius) * (180 / Math.PI);
  } else {
    next.grounded = false;
    next.vx *= drag;
    next.vy += physics.gravity * dt;
    next.spin *= drag;
  }

  next.x += next.vx * dt;
  next.y += next.vy * dt;
  next.angle += next.spin * dt;

  if (next.x < radius || next.x > right) {
    next.x = clamp(next.x, radius, right);
    next.vx *= -physics.wallBounce;
    next.spin *= -physics.wallBounce;
  }
  if (next.y < radius) {
    next.y = radius;
    next.vy = Math.abs(next.vy) * physics.bounce;
  }
  if (next.y >= floor) {
    next.y = floor;
    if (next.vy > physics.groundBounceThreshold) {
      next.vy *= -physics.bounce;
      next.vx *= physics.wallBounce;
    } else {
      next.vy = 0;
      next.grounded = true;
    }
  }
  return next;
}

// Split elapsed time into short steps so collision/drag remain stable on
// devices where frame delivery is inconsistent. No DOM measurements here.
export function advanceBean(bean: Bean, bounds: Bounds, seconds: number): Bean {
  let time = Math.max(0, seconds);
  let next = bean;
  while (time > 0) {
    const dt = Math.min(physics.maxStepSeconds, time);
    next = step(next, bounds, dt);
    time -= dt;
  }
  return next;
}

export function beanIsSettled(bean: Bean): boolean {
  return bean.grounded && bean.vx === 0 && bean.vy === 0;
}

export function beanLifecycle(age: number, finalStrikeAt: number, settledAt?: number) {
  // Stay fully visible until the last strike has occurred; at rest pause,
  // then dissolve. A hard stop handles pathological/unsettled trajectories.
  const fadeAt = Math.min(
    finalStrikeAt + timing.maxRollSeconds,
    settledAt === undefined ? Infinity : settledAt + timing.settleSeconds,
  );
  const opacity = clamp(1 - (age - fadeAt) / timing.fadeSeconds, 0, 1);
  return { opacity, complete: opacity === 0 };
}
