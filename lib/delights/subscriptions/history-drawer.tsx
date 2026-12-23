"use client";

import { createContext, useContext, useRef, useState, type ReactNode } from "react";
import { canAnimateDelights } from "../shared/motion";
import { HistoryYarn } from "./calendar-lookout";
import { canUnwind } from "./procedures";

// Share a cooldown across drawers, scoped to this visit.
const TryYarn = createContext<() => boolean>(() => false);

export function FilingRoom({ children }: { children: ReactNode }) {
  const last = useRef(-Infinity);
  function tryYarn() {
    const now = performance.now();
    if (!canAnimateDelights() || !canUnwind(now, last.current, Math.random())) return false;
    last.current = now;
    return true;
  }
  return <TryYarn.Provider value={tryYarn}>{children}</TryYarn.Provider>;
}

export function useDrawer() {
  const tryYarn = useContext(TryYarn);
  const [open, setOpen] = useState(false);
  const [tangled, setTangled] = useState(false);
  function toggle(expanded: boolean) {
    setOpen(expanded);
    setTangled(expanded && tryYarn());
  }
  return { open, toggle, yarn: tangled && <HistoryYarn motion /> };
}
