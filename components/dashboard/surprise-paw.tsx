import styles from "./surprise-paw.module.css";

export function SurprisePaw() {
  return (
    <svg className={styles.peek} viewBox="0 0 100 60" aria-hidden="true">
      <g className={styles.bean}>
        <ellipse cx="48" cy="37" rx="6" ry="9" fill="#e19774" />
        <path d="M48 29c-6 6 6 10 0 16" stroke="#8b4938" fill="none" />
      </g>
      <g className={styles.leg} stroke="#483a34" strokeWidth="1.6" strokeLinejoin="round">
        <path d="M66 -45h28v76H66Z" fill="#aa9b90" />
        <path d="M66 3l16 4-16 3m28 3-15 4 15 3" fill="#665852" />
        <path d="M66 25q6 4 12 0t16 1c12 28-36 30-31 7Z" fill="#fff6e8" />
        <path d="M74 46q-3-4 0-8m9 8q-2-4 0-8" fill="none" strokeLinecap="round" />
      </g>
    </svg>
  );
}
