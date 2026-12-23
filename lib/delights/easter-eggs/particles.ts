import { EGG_TIMING } from "./registry";

const colors = ["#d79878", "#f1c468", "#a7b18a", "#e5a2a5", "#b3a2c6", "#84bdbe"] as const;

export function makeRainParticles(random = Math.random, count: number = EGG_TIMING.beanCount) {
  return Array.from({ length: Math.max(0, Math.min(EGG_TIMING.beanCount, Math.floor(count))) }, (_, id) => ({
    id,
    color: colors[Math.min(colors.length - 1, Math.floor(random() * colors.length))],
    left: 3 + 94 * random(),
    size: 10 + 14 * random(),
    delay: 620 * random(),
    duration: 1800 + 800 * random(),
    drift: 110 * (random() - .5),
    rotation: 450 * (random() - .5),
  }));
}
