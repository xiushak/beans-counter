export type TransactionDraft<Base, Values> = { base: Base; values: Values };

export function updateTransactionDraft<Base, Values extends Record<string, string | boolean>>(
  draft: TransactionDraft<Base, Values> | undefined,
  snapshot: Base,
  values: Values,
  savedValues: (base: Base) => Values,
): TransactionDraft<Base, Values> | undefined {
  const base = draft?.base ?? snapshot;
  const saved = savedValues(base);
  return Object.keys(values).some((field) => values[field] !== saved[field]) ? { base, values } : undefined;
}
