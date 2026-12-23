import { subscriptionEggs, type EggCollection, type SubscriptionEggId } from "../easter-eggs/registry";

export const officeTiming = {
  tapWindowMs: 5500,
  taps: 9,
  reducedMs: 4800,
  yarnChance: .035,
  yarnCooldownMs: 90_000,
} as const;

export function officeCollection(dispatch: (id: SubscriptionEggId) => void): EggCollection<SubscriptionEggId> {
  return { title: "The Bean Department", entries: subscriptionEggs, dispatch };
}

const deliveries = ["tuna", "egg", "yogurt"] as const;
export type Delivery = typeof deliveries[number];

export function nextDelivery(previous: Delivery | null): Delivery {
  return previous ? deliveries[(deliveries.indexOf(previous) + 1) % deliveries.length] : deliveries[0];
}

export function countPets() {
  let taps: number[] = [];
  return (now: number) => {
    taps = taps.filter(at => now - at <= officeTiming.tapWindowMs);
    taps.push(now);
    if (taps.length < officeTiming.taps) return false;
    taps = [];
    return true;
  };
}

export function canUnwind(now: number, previous: number, roll: number) {
  return now - previous >= officeTiming.yarnCooldownMs && roll < officeTiming.yarnChance;
}
