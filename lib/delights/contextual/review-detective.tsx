import Image from "next/image";
import { BeansproutLine } from "../beansprout-line";
import styles from "./contextual.module.css";

export function ReviewDetective() {
  return <div className={styles.detective} aria-hidden="true">
    <span className={styles.detectiveArt}>
      <Image src="/delights/beansprout-side-eye.png" alt="" width={100} height={91} unoptimized />
      <svg viewBox="0 0 64 64" className={styles.glass}>
        <path d="m39 41 17 17" stroke="#7b5947" strokeWidth="9" strokeLinecap="round"/>
        <circle cx="26" cy="26" r="19" fill="#f9f2df" fillOpacity=".16" stroke="#7b5947" strokeWidth="5"/>
        <path d="M16 22a12 12 0 0 1 12-9" fill="none" stroke="#fff6ea" strokeWidth="2" strokeLinecap="round"/>
      </svg>
    </span>
    <BeansproutLine scene="detective" />
  </div>;
}
