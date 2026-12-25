import Image from "next/image";
import { BeansproutLine } from "../beansprout-line";
import styles from "./contextual.module.css";

export function ReviewDetective() {
  return <div className={styles.detective} aria-hidden="true">
    <span className={styles.detectiveArt}>
      <Image src="/delights/beansprout-side-eye.png" alt="" width={100} height={91} unoptimized />
      <Image className={styles.glass} src="/delights/art/lens.webp" alt="" width={64} height={64} unoptimized />
    </span>
    <BeansproutLine scene="detective" />
  </div>;
}
