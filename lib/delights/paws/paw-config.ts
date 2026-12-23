// Tunable constants for all spending-card mischief. Durations are milliseconds
// unless named in seconds; physics velocities are CSS pixels per second.
export const pawConfig = {
  firstAutomaticDelay: 7_000,
  automaticInterval: 43_000,
  maxActiveBats: 8,
  doubleTroubleChance: 0.13,
  elusiveTailChance: 0.09,
  elusiveTailDuration: 2_300,
  tailWiggleDuration: 650,
  overload: {
    threshold: 10,
    window: 3_000,
    cooldown: 12_000,
    duration: 2_850,
    extraBats: 2,
    // Leave the original right-hand tail zone clear, even on narrow cards.
    leftMinPercent: 2,
    leftMaxPercent: 49,
  },
  animation: {
    approach: 0.48,
    firstRetract: 0.96,
    secondStrikeDelay: 0.68,
    secondApproach: 0.38,
    secondRetract: 0.45,
    settleSeconds: 0.48,
    fadeSeconds: 0.55,
    maxRollSeconds: 4.15,
    maxFrameSeconds: 0.065,
  },
  physics: {
    // The rendered bean tumbles within a 26px collision circle.
    radius: 13,
    gravity: 520,
    bounce: 0.53,
    wallBounce: 0.69,
    groundFriction: 320,
    airDrag: 0.12,
    groundSleepSpeed: 14,
    groundBounceThreshold: 48,
    maxStepSeconds: 1 / 120,
    minLaunchSpeed: 245,
    maxLaunchSpeed: 440,
    maxLaunchAngle: 0.8,
  },
} as const;

export const beanColors = ["#f6ad79", "#a3d8a0", "#f5cf69", "#ed94ac", "#bca9fc", "#83d8df"] as const;
