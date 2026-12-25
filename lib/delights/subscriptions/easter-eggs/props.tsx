import { Art } from "../../shared/art";
import type { Delivery } from "../procedures";
import styles from "./desk.module.css";

export function DeskCalendar({ loose }: { loose: boolean }) {
  return <g>
    <Art name="calendar" x={104} y={41} width={57} height={55} />
    {loose && [0, 1, 2].map(i => (
      <Art key={i} name="sheet" className={styles.sheet} x={108} y={53} width={44} height={40} />
    ))}
  </g>;
}

export function AuditBoard() {
  return <g transform="rotate(9 128 71)">
    <Art name="board" x={105} y={38} width={47} height={58} />
    <Art name="sheet" className={styles.notes} x={111} y={51} width={35} height={34} />
    <Art name="check" className={styles.seal} x={127} y={73} width={16} height={15} />
  </g>;
}

export function Yarn() {
  return <>
    <Art name="thread" className={styles.thread} x={88} y={29} width={72} height={70} />
    <Art name="yarn" className={styles.ball} x={105} y={55} width={43} height={43} />
  </>;
}

export function DeliveryApplication({ delivery }: { delivery: Delivery }) {
  return <g className={styles.form}>
    <Art name="sheet" x={103} y={34} width={53} height={62} />
    <Art name={delivery} x={110} y={50} width={39} height={29} />
  </g>;
}
