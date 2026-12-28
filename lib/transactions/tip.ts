export function dollars(input: string) {
  if (!/^\d{1,10}(?:\.\d{1,2})?$/.test(input)) return 0;
  const [whole, fraction = ""] = input.split(".");
  return Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
}

export function withTip(base: number, percent: number) {
  return base + Math.round((base * percent) / 100);
}
