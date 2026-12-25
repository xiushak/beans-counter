"use client";

import Image from "next/image";
import { useSyncExternalStore } from "react";
import styles from "./scroll-to-top.module.css";

function subscribe(update: () => void) {
  window.addEventListener("scroll", update, { passive: true });
  window.addEventListener("resize", update);
  return () => {
    window.removeEventListener("scroll", update);
    window.removeEventListener("resize", update);
  };
}

export function ScrollToTop() {
  const visible = useSyncExternalStore(
    subscribe,
    () => window.scrollY >= window.innerHeight,
    () => false,
  );

  if (!visible) return null;

  return (
    <button
      type="button"
      className={styles.button}
      aria-label="Scroll to top"
      onClick={() => {
        const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
        window.scrollTo({ top: 0, behavior: reduced.matches ? "instant" : "smooth" });
      }}
    >
      <Image src="/delights/art/top.webp" alt="" width={40} height={40} unoptimized />
    </button>
  );
}
