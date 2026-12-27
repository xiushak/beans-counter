"use client";

import { useState } from "react";
import { displayAmount, displayDay } from "@/lib/format";
import { BalanceLine } from "./balance-line";

export function Trend({ totals, label, start, events, baseline }: {
  totals: number[]; label: string; start: string; baseline?: number;
  events: { day: string; name: string; amount: number }[];
}) {
  const [index, setIndex] = useState<number | null>(null);
  const selected = Math.min(index ?? 0, totals.length - 1);
  const day = new Date(Date.parse(start) + (selected - 1) * 86400000).toISOString().slice(0, 10);
  const rows = events.filter(row => row.day === day);
  return <div className="relative" onPointerLeave={() => setIndex(null)}>
    <BalanceLine totals={totals} label={label} baseline={baseline} />
    <input type="range" className="absolute inset-0 h-full w-full opacity-0 cursor-crosshair" min={1} max={totals.length - 1}
      aria-label={label + " · inspect day"} value={selected || 1}
      onChange={event => setIndex(Number(event.target.value))} onFocus={() => setIndex(1)} onBlur={() => setIndex(null)}
      onKeyDown={event => { if (event.key === "Escape") setIndex(null); }}
      onPointerMove={event => {
        const box = event.currentTarget.getBoundingClientRect();
        setIndex(Math.max(1, Math.round((event.clientX - box.left) / box.width * (totals.length - 1))));
      }} />
    {selected > 0 && <div className="pointer-events-none absolute bottom-full left-0 z-10 rounded-lg bg-white p-2 text-xs text-stone-900 shadow-lg" role="status">
      <strong>{displayDay(day)} · {displayAmount(totals[selected])}</strong>
      {rows.slice(0, 4).map((row, i) => <p key={i}>{row.name} · {displayAmount(row.amount)}</p>)}
      {rows.length > 4 && <p>+{rows.length - 4} more</p>}
    </div>}
  </div>;
}
