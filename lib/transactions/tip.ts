export function dollars(input: string) {
  if (!/^\d{1,10}(?:\.\d{1,2})?$/.test(input)) return 0;
  const [whole, fraction = ""] = input.split(".");
  return Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
}

// Percentages are hundredths of a percent. The bill retains tax and fees.
export function tipTotal(
  bill: number,
  basis: number,
  value: string,
  kind: "percent" | "cash",
) {
  const units = dollars(value);
  if (
    !bill ||
    !units ||
    (kind === "percent" && (!basis || basis > bill || units > 10000))
  )
    return 0;
  const tip = kind === "cash" ? units : Math.round((basis * units) / 10000);
  return bill + tip < 1e12 ? bill + tip : 0;
}
