"use client";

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
      <svg aria-hidden="true" width="40" height="40" viewBox="0 0 40 40">
        <path
          d="M4 16 5 5Q5 2 8 4L15 8Q20 7 25 8L32 4Q35 2 35 5L36 16C41 29 32 37 20 37S-1 29 4 16Z"
          fill="url(#bean-paper)"
          stroke="var(--accent)"
        />
        <path fill="url(#bean-clay)" d="M7 13 7 6 13 10ZM33 13 33 6 27 10Z" />
        <path fill="url(#bean-tabby)" d="M15 9q5-1 10 0l-2 4-1-3-2 4-2-4-1 3ZM4 21l6 2-6 2ZM36 21l-6 2 6 2Z" />
        <path
          d="M13 22 20 15 27 22M20 16V29"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    </button>
  );
}
