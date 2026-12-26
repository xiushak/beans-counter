import { Art } from "./shared/art";
import { BeansproutLine } from "./beansprout-line";
import styles from "./beansprout-loading.module.css";

function Biscuits() {
  return (
    <>
      <Art name="chest" x={33} y={63} width={94} height={62} />
      <Art name="pillow" x={8} y={103} width={144} height={42} />
      <Art name="sleep" className={styles.nod} x={30} y={13} width={100} height={82} />
      {[56, 104].map(x => (
        <g key={x} transform={`translate(${x} 104)`}>
          <Art name="mitten" className={styles.paw} x={-17} y={-15} width={34} height={29} />
        </g>
      ))}
    </>
  );
}

function CurledUp() {
  return <Art name="curled" className={styles.spin} x={10} y={13} width={140} height={134} />;
}

const animations = { biscuits: Biscuits, curled: CurledUp };

export function BeansproutLoading({ label, animation = "biscuits" }: {
  label: string;
  animation?: keyof typeof animations;
}) {
  const Animation = animations[animation];
  return (
    <div className={styles.loading}>
      <svg aria-hidden="true" viewBox="0 0 160 160" width="128" height="128">
        <Animation />
      </svg>
      <p role="status">{label}</p>
      <div aria-hidden="true"><BeansproutLine scene="loading" /></div>
    </div>
  );
}
