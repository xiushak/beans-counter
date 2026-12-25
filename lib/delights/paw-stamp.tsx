import Image from "next/image";
import { BeansproutLine } from "./beansprout-line";
import styles from "./paw-stamp.module.css";

export function PawStamp() {
  return (
    <span className={styles.approval} aria-hidden="true">
      <Image className={styles.pawStamp} src="/delights/art/print.webp" alt="" width={40} height={40} unoptimized />
      <BeansproutLine scene="saved" />
    </span>
  );
}
