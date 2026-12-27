const palette = [
  "#da7255", "#39958b", "#9072b6", "#e1a03d", "#5487bc",
  "#c76588", "#87a251", "#a26d52", "#52758b", "#b49260",
];

export function assignBreakdownColors(keys: readonly string[]): Map<string, string> {
  const colors = new Map<string, string>();
  const used = new Set<string>();
  let extraColor = 0;

  // Resolve collisions in identity order, independent of monthly spending order.
  for (const key of [...new Set(keys)].sort()) {
    let hash = 0;
    for (const character of key) hash = (Math.imul(hash, 31) + character.charCodeAt(0)) >>> 0;
    const start = hash % palette.length;
    let color: string | undefined;
    for (let offset = 0; offset < palette.length; offset++) {
      const candidate = palette[(start + offset) % palette.length];
      if (!used.has(candidate)) {
        color = candidate;
        break;
      }
    }
    // Spread additional hues around the wheel instead of repeating the palette.
    if (!color) {
      color = `hsl(${(extraColor++ * 137.508) % 360} 60% 42%)`;
    }
    used.add(color);
    colors.set(key, color);
  }
  return colors;
}
