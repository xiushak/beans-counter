"use client";

import Image from "next/image";
import { useRef, type ReactNode, type PointerEvent } from "react";
import styles from "./contextual.module.css";

export function ChartInspector({ children }: { children: ReactNode }) {
  const position = useRef<HTMLSpanElement>(null);
  function watch(event: PointerEvent<HTMLDivElement>) {
    if (!position.current) return;
    const bounds = event.currentTarget.getBoundingClientRect();
    const tilt = Math.max(-1, Math.min(1, (event.clientX - bounds.left) / Math.max(1, bounds.width) * 2 - 1));
    position.current.style.setProperty("--inspect-tilt", `${tilt * 8}deg`);
  }
  return <div onPointerMove={watch}>
    <div className={styles.inspectorStage} aria-hidden="true">
      <span className={styles.inspector} ref={position}>
        <Image src="/delights/beansprout-side-eye.png" alt="" width={65} height={59} unoptimized />
        <svg viewBox="0 0 65 59" className={styles.glasses}>
          <g fill="#eff6f0" fillOpacity=".16" stroke="#304751" strokeWidth="1.5"><circle cx="18" cy="31" r="8"/><circle cx="36" cy="32" r="8"/><path d="m26 31 2 0M10 30l-3-3m37 4 4-5" fill="none"/></g>
        </svg>
      </span>
    </div>
    {children}
  </div>;
}
