"use client";

import { createContext, useContext, useSyncExternalStore, type ReactNode } from "react";
import { defaults, parsePreferences, type Preferences } from "@/lib/preferences/display";

const key = "beans:display";
const DisplayContext = createContext({ ...defaults, ready: false });
export const useDisplayPreferences = () => useContext(DisplayContext);

function subscribe(refresh: () => void) {
  window.addEventListener("storage", refresh);
  window.addEventListener(key, refresh);
  return () => {
    window.removeEventListener("storage", refresh);
    window.removeEventListener(key, refresh);
  };
}

function snapshot() {
  try { return localStorage.getItem(key); } catch { return null; }
}

export function DisplayProvider({ children }: { children: ReactNode }) {
  const raw = useSyncExternalStore<string | null | undefined>(subscribe, snapshot, () => undefined);
  return <DisplayContext.Provider value={{ ...parsePreferences(raw ?? null), ready: raw !== undefined }}>{children}</DisplayContext.Provider>;
}

export function saveDisplayPreferences(update: Partial<Preferences>) {
  const value = { ...parsePreferences(snapshot()), ...update };
  localStorage.setItem(key, JSON.stringify(value));
  // Only these two choices are needed by the server.
  if (update.size !== undefined) document.cookie = `beans-size=${value.size}; Path=/; Max-Age=31536000; SameSite=Lax`;
  if (update.landing !== undefined) document.cookie = `beans-home=${value.landing}; Path=/; Max-Age=31536000; SameSite=Lax`;
  window.dispatchEvent(new Event(key));
}
