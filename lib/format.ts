const USD = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });
const DAY = new Intl.DateTimeFormat("en-US", {
  timeZone: "UTC", year: "numeric", month: "short", day: "numeric",
});

export function displayAmount(amountMinor: number): string {
  return USD.format(amountMinor / 100);
}

export function displayDay(day: string): string {
  return DAY.format(new Date(`${day}T00:00:00Z`));
}

export function displayCard(card: string, ending?: string): string {
  return ending ? `${card} ending in ${ending}` : card;
}
