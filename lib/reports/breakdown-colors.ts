const palette = [
  "#b84f35", "#287d78", "#8263aa", "#b27c20", "#3c78ad",
  "#ad507e", "#638439", "#705e50", "#527d92", "#9c6743",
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
