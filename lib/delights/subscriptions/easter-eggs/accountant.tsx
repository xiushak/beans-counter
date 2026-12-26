import { Art } from "../../shared/art";
import styles from "./desk.module.css";

function Eye({ x }: { x: number }) {
  return <g transform={`translate(${x} 52)`}>
    <g className={styles.eye}>
      <g className={styles.pupil}>
        <Art name="eye" x={-8.5} y={-8} width={17} height={16} />
      </g>
    </g>
  </g>;
}

function Paw() {
  return <Art name="mitten" x={-12} y={-10} width={24} height={20} />;
}

export function Accountant({ audit, box, stamp, watch }: {
  audit: boolean; box: boolean; stamp: boolean; watch: boolean;
}) {
  return <>
    <Art name="chest" x={14} y={53} width={72} height={44} />
    <g className={styles.head}>
      <Art name="ear" className={styles.ear} x={0} y={0} width={40.625} height={33.75} />
      <Art name="head" x={0} y={0} width={100} height={90} />
      <Eye x={37} /><Eye x={69} />
      {audit && <Art name="glasses" className={styles.glasses} x={18} y={37} width={71} height={30} />}
      <Art name="alarm" className={styles.alarm} x={92} y={12} width={9} height={24} />
    </g>
    {box && <Art name="box-front" className={styles.box} x={6} y={69} width={87} height={34} />}
    <g transform={box ? "translate(26 75)" : "translate(26 92)"}><Paw /></g>
    <g transform={box ? "translate(74 75)" : "translate(74 92)"}>
      <g className={styles.arm}>
        {watch && <Art name="watch" className={styles.watch} x={-4} y={-28} width={28} height={33} />}
        {stamp && <Art name="stamp" x={-3} y={-16} width={26} height={28} />}
        <Paw />
      </g>
    </g>
  </>;
}
