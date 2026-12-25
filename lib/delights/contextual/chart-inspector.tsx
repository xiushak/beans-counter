"use client";

import { ThemeImage } from "@/lib/themes/provider";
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
        <ThemeImage art="side-eye" alt="" width={65} height={59} />
        <ThemeImage className={styles.glasses} art="glasses" alt="" width={48} height={20} />
      </span>
    </div>
    {children}
  </div>;
}
