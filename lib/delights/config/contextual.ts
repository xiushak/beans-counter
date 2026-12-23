// Contextual effects never change workbook or chart state.
export const contextual = {
  noticeMs: 3400,
  detectiveMs: 3200,
  inspectorMs: 2500,
  inspectorCooldownMs: 4500,
  inspectorChance: 0.24,
  receiptLimit: 128,
} as const;
