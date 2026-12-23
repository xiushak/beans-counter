import { useId } from "react";
import styles from "./desk.module.css";

function Eye({ x }: { x: number }) {
  return <g transform={`translate(${x} 49)`}>
    <g className={styles.eye}>
      <ellipse rx="8" ry="8.5" fill="#cbd19f" />
      <g className={styles.pupil} stroke="none">
        <ellipse rx="5" ry="7.4" fill="#302a28" />
        <circle cx="1.8" cy="-3" r="2" fill="#fff9ef" />
        <circle cx="-2" cy="2" r=".85" fill="#fff9ef" />
      </g>
    </g>
  </g>;
}

function Paw() {
  return <g>
    <path fill="#fff7ec" d="M-11 0Q-11-10 0-10T11 0C11 9 4 9 0 8Q-12 10-11 0Z" />
    <path stroke="#b69580" fill="none" strokeWidth="1.1" d="M-5 7q-1-3 0-5m8 5q-1-3 0-5" />
  </g>;
}

// Keep the eyes, ears and paws independently articulated in the same desk coordinates.
export function Accountant({ audit, box, stamp, watch }: {
  audit: boolean; box: boolean; stamp: boolean; watch: boolean;
}) {
  const fur = useId();
  return <>
    <defs>
      <linearGradient id={fur} x1="0" y1="0" x2="0" y2="1">
        <stop stopColor="#b6aba5" /><stop offset=".65" stopColor="#958a83" /><stop offset="1" stopColor="#796d67" />
      </linearGradient>
    </defs>
    <g fill={`url(#${fur})`}>
      <path d="M16 96Q16 58 50 60Q84 58 84 96Z" />
      <path fill="#ffefdc" stroke="none" d="M29 96Q40 57 57 70L71 96Z" />
      <g className={styles.head}>
        <g className={styles.ear}>
          <path d="M14 44Q9 29 13 10Q16 5 38 26" />
          <path d="M18 36L16 15Q24 18 30 26" fill="#d79995" stroke="none" />
        </g>
        <path d="M63 25Q86 5 88 10Q92 24 86 43" />
        <path d="M71 26Q79 18 84 15L83 36" fill="#d79995" stroke="none" />
        <path d="M14 36C5 55 13 74 50 76C87 74 95 55 86 36M28 24Q50 16 72 24" />
        <path stroke="none" d="M15 37L28 25Q50 17 72 25L85 37L74 60H25Z" />
        <path stroke="none" fill="#4c423f" d="M44 22L56 22L50 37ZM32 24L39 23L43 36ZM68 24L61 23L57 36ZM12 43L23 48L11 49ZM12 54L22 56L14 59ZM88 43L77 48L89 49ZM88 54L78 56L86 59Z" />
        <path fill="#fff3e2" stroke="none" d="M29 67Q32 54 50 57Q68 54 71 67Q51 83 29 67Z" />
        <Eye x={33} /><Eye x={67} />
        <path d="M46 57Q50 55 54 57Q50 65 46 57Z" fill="#d08c84" strokeWidth="1" />
        <path d="M50 61Q48 66 43 63M50 61Q52 66 57 63M28 60L5 57M28 63L7 66M72 60L95 57M72 63L93 66"
          fill="none" strokeWidth="1.1" />
        {audit && <g className={styles.glasses} stroke="#783e32" strokeWidth="2.5" fill="#fff8e833">
          <circle cx="33" cy="51" r="13" /><circle cx="67" cy="51" r="13" />
          <path d="M46 50Q50 47 54 50M20 48L12 44M80 48L88 44" fill="none" />
          <path d="M24 49L30 43M58 49L64 43" stroke="#fff" />
        </g>}
        <g className={styles.alarm} fill="#b04e3f" stroke="none">
          <path d="M94 17L101 19L96 30H93Z" /><circle cx="94" cy="34" r="2" />
        </g>
      </g>
    </g>
    {box && <g className={styles.box} fill="#dfac73">
      <path d="M9 75H91V102H9Z" />
      <path fill="#f2cb92" d="M9 75L2 65H83L91 75ZM9 75H91L85 87H3Z" />
      <path fill="#fbdfaa" stroke="none" d="M43 87H57V101L53 99L49 101L43 98Z" />
      <path d="M70 97H83M73 94V90M80 94V90" strokeWidth="1.4" />
    </g>}
    <g transform={box ? "translate(26 75)" : "translate(26 92)"}><Paw /></g>
    <g transform={box ? "translate(74 75)" : "translate(74 92)"}>
      <g className={styles.arm}>
        {watch && <g className={styles.watch}>
          <circle cx="10" cy="-24" r="4" fill="none" />
          <circle cx="10" cy="-9" r="14" fill="#eab760" />
          <circle cx="10" cy="-9" r="10.5" fill="#fff7df" strokeWidth="1" />
          <path d="M10-16V-9L16-6" fill="none" />
        </g>}
        {stamp && <g fill="#b75747">
          <path d="M7 5V-4Q-1-13 9-15Q22-15 13-3V5Z" />
          <rect x="-3" y="3" width="26" height="7" rx="2" fill="#e5b27b" />
          <path d="M-2 11H22" strokeWidth="3" />
        </g>}
        <Paw />
      </g>
    </g>
  </>;
}
