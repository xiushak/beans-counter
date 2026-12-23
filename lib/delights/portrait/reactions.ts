// Portrait timing and odds. Idle odds are evaluated only on an eligible quiet check.
export const portraitConfig = {
  napDelayMs: 180_000,
  idleCheckMs: 30_000,
  quietForMs: 14_000,
  morningStartHour: 5,
  morningEndHour: 11,
  morningDelayMs: 850,
  napWakeMovementPx: 7,
  sleepStorageKey: "beansprout:morning-stretch:v1",
  idleOdds: { blep: .015, grooming: .11, demands: .17 },
  rareLoafEvery: 10,
  flopEvery: 3,
} as const;

export const reactionConfig = {
  rest: { durationMs: 0, priority: 0 },
  pet: { durationMs: 1450, priority: 50 },
  flop: { durationMs: 2300, priority: 50 },
  swat: { durationMs: 1450, priority: 50 },
  loaf: { durationMs: 4000, priority: 60 },
  stretch: { durationMs: 3800, priority: 25 },
  yawn: { durationMs: 2800, priority: 30 },
  sleeping: { durationMs: 0, priority: 80 },
  demands: { durationMs: 6500, priority: 10 },
  grooming: { durationMs: 4300, priority: 10 },
  headTilt: { durationMs: 2100, priority: 35 },
  napInterrupted: { durationMs: 4500, priority: 100 },
  blep: { durationMs: 5400, priority: 10 },
  meow: { durationMs: 2400, priority: 60 },
  pspsps: { durationMs: 2800, priority: 60 },
  boop: { durationMs: 2400, priority: 60 },
  egg: { durationMs: 4400, priority: 60 },
  yogurt: { durationMs: 4400, priority: 60 },
  tuna: { durationMs: 4400, priority: 60 },
  catnip: { durationMs: 3600, priority: 60 },
} as const;

export type Pose = keyof typeof reactionConfig;
export type Reaction = { pose: Pose; text?: string; serial: number };
export const restReaction: Reaction = { pose: "rest", serial: 0 };

export function canInterrupt(current: Pose, next: Pose) {
  // Side-eye always wins over any other temporary reaction, even a manual one.
  if (current === "napInterrupted") return false;
  if (next === "sleeping") return true;
  return reactionConfig[next].priority >= reactionConfig[current].priority;
}

export function nextAfterReaction(pose: Pose): Pose {
  return pose === "yawn" ? "sleeping" : "rest";
}

export function reactionForActivity(pose: Pose): Pose | undefined {
  if (pose === "sleeping") return "napInterrupted";
  if (pose === "yawn") return "rest";
}

export function petPose(count: number, previous: Pose): Pose {
  if (count % portraitConfig.rareLoafEvery === 0) return "loaf";
  if (previous === "flop") return "swat";
  if (previous === "blep") return "blep";
  return count % portraitConfig.flopEvery === 0 ? "flop" : "pet";
}

export function idlePose(random: () => number = Math.random): Pose | undefined {
  const roll = random();
  const { blep, grooming, demands } = portraitConfig.idleOdds;
  if (roll < blep) return "blep";
  if (roll < blep + grooming) return "grooming";
  if (roll < blep + grooming + demands) return "demands";
}

export function localDateKey(date: Date): string {
  const pad = (part: number) => String(part).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function shouldMorningStretch(date: Date, lastDate: string | null): boolean {
  return date.getHours() >= portraitConfig.morningStartHour &&
    date.getHours() < portraitConfig.morningEndHour &&
    localDateKey(date) !== lastDate;
}

export function nextIdleCheckMs(lastActivityAt: number, now: number): number {
  const yawnAt = lastActivityAt + portraitConfig.napDelayMs - reactionConfig.yawn.durationMs;
  return Math.min(portraitConfig.idleCheckMs, Math.max(0, yawnAt - now));
}
