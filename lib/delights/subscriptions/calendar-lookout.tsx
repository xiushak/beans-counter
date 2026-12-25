import { useState, type ButtonHTMLAttributes, type CSSProperties } from "react";
import { BeansproutLine } from "../beansprout-line";
import { pickLine } from "../dialogue";
import { Accountant } from "./easter-eggs/accountant";
import { AuditBoard, DeskCalendar, DeliveryApplication, Yarn } from "./easter-eggs/props";
import type { Delivery } from "./procedures";
import styles from "./easter-eggs/desk.module.css";

const deliveryScenes = { tuna: "forbiddenTuna", egg: "forbiddenEgg", yogurt: "forbiddenYogurt" } as const;
const scenes = {
  nine: "boxClub",
  audit: "catAudit",
  yarn: "yarnTrouble",

  calendar: "calendarAttack",
} as const;

type Performance = keyof typeof scenes | "tuna";
type LookoutProps = {
  delivery: Delivery;
  effect: Performance | null;
  durationMs: number;
  motion: boolean;
  idle: boolean;
  buttonProps: ButtonHTMLAttributes<HTMLButtonElement>;
  onCalendar: () => void;
  onDismiss: () => void;
};

// These are stage props. No schedule records, form controls or save handlers belong here.
function Paperwork({ effect, delivery }: { effect: Performance; delivery: Delivery }) {
  if (effect === "nine") return <div className={styles.card}>
    <small>Pretend membership</small>
    <strong>Premium Cardboard Box Membership</strong>
    <span>0 beans/month · Unlimited sitting privileges.</span>
  </div>;
  if (effect === "tuna") return <div className={styles.card}>
    <small>Make-believe · Beansprout</small>
    <strong>Unlimited {{ tuna: "Tuna", egg: "Egg", yogurt: "Yogurt" }[delivery]} Delivery</strong>
    <span>999 beans/month · Daily delivery</span>
  </div>;
  return <small>{{ audit: "Cat audit · Official nonsense", yarn: "Yarn trouble", calendar: "Calendar attack" }[effect]}</small>;
}

export function CalendarLookout({ delivery, effect, durationMs, motion, idle, buttonProps, onCalendar, onDismiss }: LookoutProps) {
  const scene = effect === "tuna" ? delivery : effect;
  const [pet, setPet] = useState("");
  return <div className={styles.lookout}>
    <div className={styles.desk} data-scene={effect ?? "rest"} data-motion={motion} data-idle={idle}
      style={{ "--act": `${durationMs}ms` } as CSSProperties}>
      <div className={styles.stage}>
        <svg filter="url(#bean-watercolor)" key={scene ?? pet} viewBox="0 0 164 112" aria-hidden="true" stroke="#304751"
          strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
          <ellipse cx="84" cy="97" rx="80" ry="6" fill="#79503920" stroke="none" />
          {(!effect || effect === "calendar") && <DeskCalendar loose={!!effect} />}
          {effect === "audit" && <AuditBoard />}
          {effect === "tuna" && <DeliveryApplication delivery={delivery} />}
          <g className={!effect && pet ? styles.pet : undefined}>
            <Accountant audit={effect === "audit"} box={effect === "nine"}
              stamp={effect === "audit" || effect === "tuna"} watch={!effect} />
          </g>
          {effect === "yarn" && <Yarn />}
        </svg>
        <button {...buttonProps} className={styles.cat} type="button" aria-label="Pet Beansprout, Keeper of the Calendar. Hold or press Shift+Enter for the secret menu."
          onClick={event => {
            buttonProps.onClick?.(event);
            if (!effect && !event.defaultPrevented && !buttonProps["aria-expanded"]) setPet(pickLine("lookoutPet", Math.random, pet));
          }} />
        {(!effect || effect === "calendar") && <button className={styles.calendar} type="button"
          aria-label="Turn Beansprout’s desk calendar" onClick={onCalendar} />}
      </div>
      <div className={styles.copy} key={scene}>
        {effect ? <>
          <Paperwork delivery={delivery} effect={effect} />
          <em className={styles.punchline}><BeansproutLine scene={effect === "tuna" ? deliveryScenes[delivery] : scenes[effect]} /></em>
        </> : <>
          <small>Keeper of the Calendar</small>
          <em>{pet || "I keep a very tight nap schedule."}</em>
          <span>Hold Beansprout for secrets</span>
        </>}
      </div>
      {effect && <button className={styles.close} type="button" onClick={onDismiss} aria-label="Dismiss Beansprout’s performance">×</button>}
    </div>
  </div>;
}

export function HistoryYarn({ motion }: { motion: boolean }) {
  return <svg filter="url(#bean-watercolor)" className={styles.history} data-motion={motion} data-scene="yarn" aria-hidden="true"
    viewBox="90 18 75 88" stroke="#304751" strokeWidth="1.9" strokeLinecap="round">
    <Yarn />
  </svg>;
}
