import Image from "next/image";
import { BeansproutLine } from "../beansprout-line";
import styles from "./contextual.module.css";

export function ReviewDetective() {
  return <div className={styles.detective} aria-hidden="true">
    <span className={styles.detectiveArt}>
      <Image src="/delights/beansprout-side-eye.png" alt="" width={100} height={91} unoptimized />
      <svg filter="url(#bean-watercolor)" viewBox="0 0 64 64" className={styles.glass}>
        <path d="m39 41 17 17" stroke="#445c5c" strokeWidth="9" strokeLinecap="round"/>
        <path d="m43 45 13 13" stroke="url(#bean-cocoa)" strokeWidth="5" strokeLinecap="round"/>
        <circle cx="26" cy="26" r="19" fill="url(#bean-teal)" fillOpacity=".28" stroke="#445c5c" strokeWidth="5"/>
        <path d="M16 22a12 12 0 0 1 12-9" fill="none" stroke="#fff6ea" strokeWidth="2" strokeLinecap="round"/>
      </svg>
    </span>
    <BeansproutLine scene="detective" />
  </div>;
}
