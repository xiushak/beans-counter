import { EGG_TIMING } from "./registry";

type Point = { x: number; y: number };

export function withinLongPressTravel(start: Point, next: Point) {
  return Math.hypot(next.x - start.x, next.y - start.y) <= EGG_TIMING.longPressTravelPx;
}

export function isLongPress(startedAt: number, now: number, start: Point, current: Point) {
  return now - startedAt >= EGG_TIMING.longPressMs && withinLongPressTravel(start, current);
}
