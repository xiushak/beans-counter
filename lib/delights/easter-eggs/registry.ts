// Change a shortcut or add a new action here. IDs are stable effect names.
export const easterEggs = [
  { id: "bb", shortcut: "bb", name: "Surprise paw", description: "Bat a bean across the spending card.", durationMs: 0, kind: "paw" },
  { id: "meow", shortcut: "meow", name: "Meow", description: "Ask the accountant for her opinion.", durationMs: 0, kind: "portrait" },
  { id: "zoomies", shortcut: "zoomies", name: "Zoomies", description: "A very urgent lap around the office.", durationMs: 4200, kind: "visual" },
  { id: "loaf", shortcut: "loaf", name: "Loaf", description: "Fresh from the accounting oven.", durationMs: 0, kind: "portrait" },
  { id: "pspsps", shortcut: "pspsps", name: "Pspsps", description: "Call Beansprout over.", durationMs: 0, kind: "portrait" },
  { id: "tuna", shortcut: "tuna", name: "Tuna", description: "A little fish to follow.", durationMs: 3500, kind: "visual" },
  { id: "beans", shortcut: "beans", name: "Bean rain", description: "A colorful accounting spill.", durationMs: 3400, kind: "visual" },
  { id: "catnip", shortcut: "catnip", name: "Catnip", description: "Five seconds of unusually enthusiastic accounting.", durationMs: 5000, kind: "mixed" },
  { id: "sleep", shortcut: "sleep", name: "Nap", description: "Declare an immediate union break.", durationMs: 0, kind: "portrait" },
  { id: "boop", shortcut: "boop", name: "Boop", description: "A little nose boop.", durationMs: 0, kind: "portrait" },
] as const;

export type EasterEggId = (typeof easterEggs)[number]["id"];
export type VisualEggId = Extract<(typeof easterEggs)[number], { kind: "visual" }>["id"];
export type EffectId = EasterEggId | "stop";
export type EffectDetail = { id: EffectId; automatic?: boolean };

export const CATNIP_VISUALS = ["zoomies", "beans"] as const satisfies readonly VisualEggId[];

export const EGG_TIMING = {
  doubleBTapMs: 400,
  typingTimeoutMs: 1100,
  longPressMs: 650,
  longPressTravelPx: 12,
  reducedMotionMs: 1700,
  beanCount: 28,
  catnipPawIntervalMs: 1150,
} as const;

export const EFFECT_EVENT = "beansprout:effect";

export function dispatchEffect(id: EffectId, automatic = false) {
  window.dispatchEvent(new CustomEvent<EffectDetail>(EFFECT_EVENT, { detail: { id, automatic } }));
}

export function effectDuration(id: EasterEggId) {
  return easterEggs.find(egg => egg.id === id)?.durationMs ?? 0;
}
