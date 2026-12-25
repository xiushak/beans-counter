import { isUpcoming, type Bill, type plantGrowth } from "./model";
import styles from "./views.module.css";

export function PaydayDelivery({ bill, today, motion }: { bill: Bill; today: string; motion: boolean }) {
  if (bill.direction !== "Money in" || !isUpcoming(bill, today)) return null;
  return <span className={styles.post} data-motion={motion} aria-hidden="true">
    <span className={styles.supervisor} />
    <svg filter="url(#bean-watercolor)" width="40" height="36" viewBox="0 0 40 36" fill="url(#bean-paper)" stroke="#445c5c" strokeWidth="1.6" strokeLinejoin="round">
      <path d="M3 15 19 4l17 11v17H3Z" fill="url(#bean-clay)" />
      <g className={styles.harvest}>
        <ellipse fill="url(#bean-clay)" cx="13" cy="11" rx="6" ry="4" transform="rotate(35 13 11)" />
        <ellipse fill="url(#bean-ochre)" cx="24" cy="10" rx="5" ry="7" transform="rotate(27 24 10)" />
      </g>
      <path d="M3 15 19 24 36 15v17H3Z" />
      <path d="M3 32 19 22 36 32" />
      <circle cx="19" cy="22" r="3.5" fill="url(#bean-clay)" />
    </svg>
  </span>;
}

export function BattingPaw() {
  return <svg filter="url(#bean-watercolor)" aria-hidden="true" viewBox="0 0 58 40" className={styles.paw}>
    <path d="M4 0Q4 31 33 34L40 17Q23 12 24 0" fill="url(#bean-tabby)" stroke="#304751" strokeWidth="2"/>
    <path d="M6 8l11 4-8 2m3 5 10-1-6 6" fill="#304751"/>
    <path d="M29 32Q20 18 34 13Q43 9 46 16Q55 18 53 26Q51 37 39 36Z" fill="url(#bean-paper)" stroke="#304751" strokeWidth="2"/>
    <path d="M46 16l-4 3m10 4-5 1" stroke="#806460" strokeWidth="1.5" />
  </svg>;
}

export function Plant({ growth, annual }: { growth: ReturnType<typeof plantGrowth>; annual: boolean }) {
  const height = { unknown: 27, sprout: 17, leafy: 29, mature: 40 }[growth];
  return <svg filter="url(#bean-watercolor)" className={styles.plant} aria-hidden="true" viewBox="0 0 124 90" stroke="#445c5c" strokeWidth="1.8" strokeLinejoin="round">
    <ellipse cx="60" cy="83" rx="30" ry="4" fill="#ecded0" stroke="none" />
    <g className={styles.stem}>
      <path d={`M60 61Q55 48 60 ${58 - height}`} stroke="#547053" strokeWidth="3" fill="none" />
      <g transform={`translate(60 ${58 - height})`}>
        <path d="M-1 9Q-3-6-21-5Q-17 12-1 9" fill="url(#bean-sage)" />
        <path d="M-1 11Q5-4 20 0Q17 15-1 11" fill="url(#bean-sage)" />
        {annual && <g fill="url(#bean-clay)">
          <path d="M0 3C-14 4-13-7-6-7C-9-18 4-20 5-10C15-14 16-2 8-2C13 6 3 10 0 3Z" />
          <circle cy="-5" cx="1" r="4" fill="url(#bean-ochre)" />
        </g>}
      </g>
      {growth === "mature" && <path d="M58 45Q48 30 33 37Q44 52 58 45Q71 48 81 34Q70 32 58 45" fill="url(#bean-sage)"/>}
    </g>
    <path d="M40 57h40l-5 23q-15 5-30 0Z" fill={growth === "unknown" ? "#dbcec2" : "url(#bean-clay)"} />
    <rect x="36" y="53" width="48" height="9" rx="3" fill="url(#bean-ochre)" />
    <path d="M52 70q2 3 4 0m8 0q2 3 4 0m-11 4q3 3 6 0" fill="none" strokeLinecap="round" />
    <g className={styles.watering}>
      <path d="M110 31c14-3 12 17 0 14M96 44 81 29l-4 5 19 18" fill="url(#bean-teal)"/>
      <rect x="92" y="28" width="21" height="25" rx="4" fill="url(#bean-teal)"/>
      <path d="M99 25Q98 13 106 15L120 18v10l-9-1Q109 35 99 25Z" fill="url(#bean-paper)"/>
      <path d="M76 38l-3 6m6-4-1 6m-6-8-5 4" stroke="#457e92" strokeLinecap="round"/>
    </g>
  </svg>;
}

export function Conveyor({ incoming }: { incoming: boolean }) {
  return <span aria-hidden="true" className={styles.machine}>
    <span className={styles.supervisor} />
    <svg filter="url(#bean-watercolor)" viewBox="0 0 178 56" width="178" height="56" stroke="#445c5c" strokeWidth="2">
      <g className={styles.lever}>
        <path d="M18 39V13" strokeWidth="4"/>
        <circle cx="18" cy="12" r="6" fill="url(#bean-clay)"/>
        <path d="M2 16q16-6 16 5t-16 4" fill="url(#bean-paper)"/>
      </g>
      <g transform={incoming ? "translate(204 0) scale(-1 1)" : undefined}>
        {[0, 1, 2].map(i => <g key={i} className={styles.bean} style={{ animationDelay: i * 0.3 + "s" }}>
          <path fill={["url(#bean-clay)", "url(#bean-ochre)", "url(#bean-sage)"][i]} d="M32 25C32 11 50 11 48 22S32 34 32 25Z"/>
          <path d="M37 24q5 0 6-5" strokeLinecap="round" fill="none" />
        </g>)}
      </g>
      <rect x="7" y="31" width="166" height="21" rx="11" fill="url(#bean-teal)" />
      <path d="M26 41H151" stroke="#edd5bb" strokeDasharray="7 5" />
      {[18, 162].map(x => <circle key={x} cx={x} cy="41" r="7" fill="url(#bean-ochre)"/>)}
    </svg>
  </span>;
}
