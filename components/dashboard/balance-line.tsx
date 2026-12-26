import { useId } from "react";

export function BalanceLine({ totals, label, baseline = 0 }: {
  totals: number[]; label: string; baseline?: number;
}) {
  const washId = useId();
  const low = Math.min(...totals);
  const high = Math.max(...totals);
  const y = (amount: number) => 60 - 56 * (amount - low) / (high - low || 1);
  const points = totals.map((amount, day) => `${day * 300 / (totals.length - 1)},${y(amount)}`);
  return (
    <svg className="w-full h-16" viewBox="0 0 300 64" preserveAspectRatio="none" role="img" aria-label={label}>
      <defs>
        <linearGradient id={washId} x1="0" y1="0" x2="0" y2="1">
          <stop stopColor="currentColor" stopOpacity=".32" />
          <stop offset="65%" stopColor="currentColor" stopOpacity=".13" />
          <stop offset="100%" stopColor="currentColor" stopOpacity=".04" />
        </linearGradient>
      </defs>
      <polygon points={`0,${y(baseline)} ${points.join(" ")} 300,${y(baseline)}`} fill={`url(#${washId})`} />
      <path d={`M0 ${y(baseline)} H300`} stroke="currentColor" opacity=".25" />
      <polyline points={points.join(" ")} fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}
