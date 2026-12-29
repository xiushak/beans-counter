type Item = { key: string; label: string; amountMinor: number };

export function spendingSlices(items: Item[], total: number, threshold = 3) {
  const ranked = [...items].sort((a, b) => b.amountMinor - a.amountMinor);
  const valid = total > 0 && ranked.every(item => item.amountMinor >= 0);
  const small = valid ? ranked.filter(item => item.amountMinor * 100 / total < threshold) : [];
  const group = small.length >= 2 ? small : [];
  const rows = ranked.slice(0, ranked.length - group.length);
  const other = { key: "group:other", label: "Other", amountMinor: group.reduce((n, item) => n + item.amountMinor, 0) };
  while (items.some(item => item.key === other.key)) other.key += "_";
  if (group.length) rows.push(other);
  let sum = 0;
  return rows.map(item => {
    const start = valid ? sum / total : 0;
    sum += item.amountMinor;
    return { ...item, start, share: valid ? item.amountMinor / total : null, children: item === other ? group : [] };
  });
}

// Inset the sector edges before rounding the corners. Keep narrow slices visible.
export function sector(start: number, share: number) {
  const angle = share * 2 * Math.PI;
  const gap = Math.min(.052, angle * .35);
  const a = start * 2 * Math.PI + gap;
  const b = a + angle - 2 * gap;
  const point = (r: number, t: number) => [100 + r * Math.sin(t), 100 - r * Math.cos(t)].join(" ");
  const large = Number(b - a > Math.PI);
  return {
    d: `M${point(92, a)} A92 92 0 ${large} 1 ${point(92, b)} L${point(70, b)} A70 70 0 ${large} 0 ${point(70, a)} Z`,
    strokeWidth: Math.min(5, gap * 78),
  };
}
