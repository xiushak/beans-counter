import { pawConfig } from "./paw-config";

export type TriggerHistory = { recent: readonly number[]; lastOverload?: number };

export function recordPawTrigger(
  history: TriggerHistory,
  now: number,
  automatic: boolean,
  config: typeof pawConfig.overload | {
    threshold: number; window: number; cooldown: number;
  } = pawConfig.overload,
): { history: TriggerHistory; overload: boolean } {
  if (automatic) return { history, overload: false };
  const recent = [...history.recent.filter(time => now - time <= config.window), now]
    .slice(-config.threshold);
  const ready = history.lastOverload === undefined || now - history.lastOverload >= config.cooldown;
  const overload = ready && recent.length >= config.threshold;
  return {
    history: {
      recent: overload ? [] : recent,
      lastOverload: overload ? now : history.lastOverload,
    },
    overload,
  };
}

export function chooseDoubleTrouble(random = Math.random, probability: number = pawConfig.doubleTroubleChance): boolean {
  return random() < probability;
}

export function chooseElusiveTail(random = Math.random, probability: number = pawConfig.elusiveTailChance): boolean {
  return random() < probability;
}

/** Choose a new position along the bottom edge for each overload peek. */
export function chooseOverloadLeft(random = Math.random): number {
  const { leftMinPercent, leftMaxPercent } = pawConfig.overload;
  return leftMinPercent + random() * (leftMaxPercent - leftMinPercent);
}
