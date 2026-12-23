"use client";

import { useState } from "react";
import { dialogue, pickLine } from "./dialogue";
import styles from "./settings-cat.module.css";

export function SettingsCat() {
  const [request, setRequest] = useState<string>(dialogue.settings[0]);

  return (
    <button
      type="button"
      className={styles.cat}
      aria-label="Hear another request from Beansprout"
      onClick={() => setRequest(pickLine("settings", Math.random, request))}
    >
      <span className={styles.bubble} aria-live="polite">{request}</span>
    </button>
  );
}
