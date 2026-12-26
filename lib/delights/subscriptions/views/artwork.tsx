import { ThemeImage } from "@/lib/themes/provider";
import { Art } from "../../shared/art";
import { isUpcoming, type Bill, type plantGrowth } from "./model";
import styles from "./views.module.css";

export function PaydayDelivery({ bill, today, motion }: { bill: Bill; today: string; motion: boolean }) {
  if (bill.direction !== "Money in" || !isUpcoming(bill, today)) return null;
  return <span className={styles.post} data-motion={motion} aria-hidden="true">
    <span className={styles.supervisor} />
    <svg width="40" height="36" viewBox="0 0 40 36">
      <g className={styles.harvest}>
        <Art name="bean" x={8} y={5} width={11} height={13} />
        <Art name="gold" x={18} y={4} width={12} height={13} />
      </g>
      <Art name="letter" x={2} y={12} width={36} height={23} />
    </svg>
  </span>;
}

export function BattingPaw() {
  return <ThemeImage aria-hidden="true" art="arm" alt="" width={58} height={40} className={styles.paw} />;
}

export function Plant({ growth, annual }: { growth: ReturnType<typeof plantGrowth>; annual: boolean }) {
  const height = { unknown: 27, sprout: 17, leafy: 29, mature: 40 }[growth];
  return <svg className={styles.plant} aria-hidden="true" viewBox="0 0 124 90">
    <g className={styles.stem}>
      <Art name={growth === "mature" ? "leafy" : "sprout"} x={38} y={58 - height} width={44} height={height + 5} />
      {annual && <Art name="flower" x={48} y={42 - height} width={24} height={22} />}
    </g>
    <Art name="pot" x={36} y={53} width={48} height={35} opacity={growth === "unknown" ? .6 : 1} />
    <g className={styles.watering}>
      <Art name="can" x={70} y={16} width={53} height={42} />
      <Art name="mitten" x={99} y={11} width={24} height={18} />
    </g>
  </svg>;
}

export function Conveyor({ incoming }: { incoming: boolean }) {
  return <span aria-hidden="true" className={styles.machine}>
    <span className={styles.supervisor} />
    <svg viewBox="0 0 178 56" width="178" height="56">
      <g className={styles.lever}>
        <Art name="lever" x={10} y={4} width={17} height={35} />
        <Art name="mitten" x={0} y={14} width={18} height={15} />
      </g>
      <g transform={incoming ? "translate(204 0) scale(-1 1)" : undefined}>
        {(["bean", "gold", "mint"] as const).map((name, i) => (
          <Art key={name} name={name} className={styles.bean} style={{ animationDelay: i * 0.3 + "s" }}
            x={32} y={13} width={17} height={17} />
        ))}
      </g>
      <Art name="belt" x={7} y={30} width={166} height={23} />
    </svg>
  </span>;
}
