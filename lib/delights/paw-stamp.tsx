import { ThemeImage } from "@/lib/themes/provider";
import { BeansproutLine } from "./beansprout-line";
import styles from "./paw-stamp.module.css";

export function PawStamp() {
  return (
    <span className={styles.approval} aria-hidden="true">
      <ThemeImage className={styles.pawStamp} art="print" alt="" width={40} height={40} />
      <BeansproutLine scene="saved" />
    </span>
  );
}
