"use client";

import Image from "next/image";
import { useEffect, useRef, useState, type ReactNode, type PointerEvent } from "react";
import { contextual } from "../config/contextual";
import styles from "./contextual.module.css";

let activeInspector: symbol | undefined;
let lastVisit = -Infinity;

export function ChartInspector({ children }: { children: ReactNode }) {
  const [visible, setVisible] = useState(false);
  const id = useRef(Symbol());
  const position = useRef<HTMLSpanElement>(null);
  const timer = useRef<number | undefined>(undefined);
  const token = id.current;
  useEffect(() => {
    function hide() {
      window.clearTimeout(timer.current);
      if (activeInspector === token) activeInspector = undefined;
      setVisible(false);
    }
    function visibility() { if (document.hidden) hide(); }
    document.addEventListener("visibilitychange", visibility);
    return () => {
      window.clearTimeout(timer.current);
      if (activeInspector === token) activeInspector = undefined;
      document.removeEventListener("visibilitychange", visibility);
    };
  }, [token]);
  function inspect() {
    if (document.hidden || activeInspector || performance.now() - lastVisit < contextual.inspectorCooldownMs ||
        Math.random() >= contextual.inspectorChance) return;
    activeInspector = token;
    lastVisit = performance.now();
    setVisible(true);
    timer.current = window.setTimeout(() => {
      if (activeInspector === token) activeInspector = undefined;
      setVisible(false);
    }, contextual.inspectorMs);
  }
  function watch(event: PointerEvent<HTMLDivElement>) {
    if (!position.current || !visible) return;
    const bounds = event.currentTarget.getBoundingClientRect();
    const tilt = Math.max(-1, Math.min(1, (event.clientX - bounds.left) / Math.max(1, bounds.width) * 2 - 1));
    position.current.style.setProperty("--inspect-tilt", `${tilt * 8}deg`);
  }
  return <div onPointerEnter={inspect} onPointerDown={inspect} onFocusCapture={inspect} onPointerMove={watch}>
    <div className={styles.inspectorStage} aria-hidden="true">
      {visible && <span className={styles.inspector} ref={position}>
        <Image src="/delights/beansprout-side-eye.png" alt="" width={65} height={59} unoptimized />
        <svg viewBox="0 0 65 59" className={styles.glasses}>
          <g fill="#eff6f0" fillOpacity=".16" stroke="#3f3631" strokeWidth="1.5"><circle cx="18" cy="31" r="8"/><circle cx="36" cy="32" r="8"/><path d="m26 31 2 0M10 30l-3-3m37 4 4-5" fill="none"/></g>
        </svg>
      </span>}
    </div>
    {children}
  </div>;
}
