import { ThemeImage } from "@/lib/themes/provider";
import { BeansproutLine } from "../beansprout-line";
import styles from "./contextual.module.css";

export function ReviewDetective() {
  return <div className={styles.detective} aria-hidden="true">
    <span className={styles.detectiveArt}>
      <ThemeImage art="side-eye" alt="" width={100} height={91} />
      <ThemeImage className={styles.glass} art="lens" alt="" width={64} height={64} />
    </span>
    <BeansproutLine scene="detective" />
  </div>;
}
