// First scheduled date on or after the cutoff. Always clamp from the original
// anchor so a February payment does not move March's payment to the 28th.
export function nextOccurrence(anchor: string, frequency: string, cutoff: string): string | null {
  if (anchor >= cutoff) return anchor;
  if (frequency === "Weekly" || frequency === "Every 2 weeks") {
    const period = (frequency === "Weekly" ? 7 : 14) * 86_400_000;
    const start = Date.parse(anchor);
    const steps = Math.ceil((Date.parse(cutoff) - start) / period);
    return new Date(start + steps * period).toISOString().slice(0, 10);
  }
  const step = frequency === "Monthly" ? 1 : frequency === "Quarterly" ? 3 : frequency === "Yearly" ? 12 : 0;
  if (!step) return null;
  const [year, month, day] = anchor.split("-").map(Number);
  const [targetYear, targetMonth] = cutoff.split("-").map(Number);
  const elapsed = (targetYear - year) * 12 + targetMonth - month;
  function occurrence(offset: number) {
    const last = new Date(Date.UTC(year, month + offset, 0)).getUTCDate();
    return new Date(Date.UTC(year, month - 1 + offset, Math.min(last, day))).toISOString().slice(0, 10);
  }
  const offset = Math.floor(elapsed / step) * step;
  const candidate = occurrence(offset);
  return candidate >= cutoff ? candidate : occurrence(offset + step);
}
