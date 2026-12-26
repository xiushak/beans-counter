"use client";

import Image from "next/image";
import { createContext, useContext, useEffect, useSyncExternalStore, type ComponentProps, type ReactNode } from "react";
import { defaultTheme, findTheme, themes, themeStorageKey, type Artwork } from "./catalog";

const ThemeContext = createContext(defaultTheme);
export const useTheme = () => useContext(ThemeContext);

function currentTheme() {
  return findTheme(document.documentElement.dataset.theme ?? null);
}

function applyTheme(id: string | null) {
  document.documentElement.dataset.theme = findTheme(id).id;
  window.dispatchEvent(new Event("beans:theme"));
}

function subscribe(notify: () => void) {
  function onStorage(event: StorageEvent) {
    if (event.key === themeStorageKey || event.key === null) applyTheme(event.newValue);
  }
  window.addEventListener("storage", onStorage);
  window.addEventListener("beans:theme", notify);
  return () => {
    window.removeEventListener("storage", onStorage);
    window.removeEventListener("beans:theme", notify);
  };
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const theme = useSyncExternalStore(subscribe, currentTheme, () => defaultTheme);
  useEffect(() => {
    const icon = document.querySelector<HTMLLinkElement>('link[rel="icon"]');
    if (icon) icon.href = theme.art.logo;
  }, [theme]);

  return <ThemeContext.Provider value={theme}>{children}</ThemeContext.Provider>;
}

export function ThemePicker() {
  const selected = useTheme();
  function choose(id: string) {
    applyTheme(id);
    try {
      localStorage.setItem(themeStorageKey, id);
    } catch {
      // With storage disabled the choice still lasts for this page.
    }
  }

  return (
    <label className="theme-picker">
      Theme
      <select value={selected.id} onChange={event => choose(event.target.value)}>
        {themes.map(({ id, label }) => <option key={id} value={id}>{label}</option>)}
      </select>
    </label>
  );
}

type Props = Omit<ComponentProps<typeof Image>, "src"> & { art: Artwork };

export function ThemeImage({ art, alt, ...props }: Props) {
  const { art: files } = useTheme();
  return <Image {...props} alt={alt} src={files[art]} unoptimized />;
}
