import Image from "next/image";
import { useEffect, useRef } from "react";
import {
  advanceBean,
  beanIsSettled,
  beanLifecycle,
  inwardNormal,
  launchBean,
  makeBatPlan,
  newBean,
  randomLaunch,
  type Bounds,
  type Point,
  type Strike,
} from "./bean-physics";
import { pawConfig } from "./paw-config";
import styles from "../surprise-paw.module.css";

export type BatSpec = { id: number; seed: number; color: string; doubleTrouble: boolean };

const timing = pawConfig.animation;
const smooth = (p: number) => {
  const x = Math.max(0, Math.min(1, p));
  return x * x * (3 - 2 * x);
};

function randomFromSeed(seed: number) {
  let n = seed >>> 0;
  return () => {
    n = (Math.imul(1664525, n) + 1013904223) >>> 0;
    return n / 4294967296;
  };
}

function distanceToEdge(strike: Strike, bounds: Bounds) {
  switch (strike.edge) {
    case 0: return strike.point.y;
    case 1: return bounds.width - strike.point.x;
    case 2: return bounds.height - strike.point.y;
    case 3: return strike.point.x;
  }
}

function placePaw(element: HTMLImageElement, strike: Strike, bounds: Bounds, reach: number, tilt = 0) {
  const inward = inwardNormal(strike.edge);
  const distance = Math.max(0, distanceToEdge(strike, bounds)) + 14;
  const x = strike.point.x - inward.x * distance * (1 - reach);
  const y = strike.point.y - inward.y * distance * (1 - reach);
  // Image origin is the tip of the toes. Move to the bean, then rotate around
  // the tip so each edge uses precisely the same foreleg drawing.
  element.style.transform = "translate3d(" + x + "px," + y + "px,0) rotate(" +
    (strike.edge * 90 + tilt) + "deg) translate(-50%,-95%)";
  element.style.opacity = reach > 0 ? "0.96" : "0";
}

function pawReach(age: number, strikeAt: number, approach: number, retreat: number) {
  if (age <= strikeAt) return smooth((age - strikeAt + approach) / approach);
  return 1 - smooth((age - strikeAt) / retreat);
}

/** One reusable illustrated foreleg; its tip is the local origin. */
function Paw({ elementRef }: { elementRef: React.RefObject<HTMLImageElement | null> }) {
  return (
    <Image ref={elementRef} className={styles.paw} src="/delights/art/leg.webp" alt="" width={64} height={124} unoptimized />
  );
}

/**
 * A self-contained card-local scene. Only mount/unmount touch React state;
 * movement runs on transforms driven by elapsed time and a resize observer.
 */
export function BatScene({ bat, onComplete }: { bat: BatSpec; onComplete: (id: number) => void }) {
  const sceneRef = useRef<HTMLDivElement>(null);
  const beanRef = useRef<HTMLSpanElement>(null);
  const firstRef = useRef<HTMLImageElement>(null);
  const secondRef = useRef<HTMLImageElement>(null);

  useEffect(() => {
    const scene = sceneRef.current;
    const beanArt = beanRef.current;
    const firstPaw = firstRef.current;
    const secondPaw = secondRef.current;
    if (!scene || !beanArt || !firstPaw) return;

    const measure = () => ({ width: scene.clientWidth, height: scene.clientHeight });
    let bounds = measure();
    const random = randomFromSeed(bat.seed);
    const plan = makeBatPlan(bounds, bat.doubleTrouble, random);
    const firstAt = timing.approach;
    const secondAt = firstAt + timing.secondStrikeDelay;
    const finalAt = plan.second ? secondAt : firstAt;
    let bean = newBean(plan.first.point, random() * 180);
    let age = 0;
    let last: number | undefined;
    let frame = 0;
    let settledAt: number | undefined;
    let secondContact: Point | undefined;
    let launched = false;
    let secondLaunched = false;

    function handleResize() {
      const next = measure();
      const scale = (point: Point) => ({
        x: point.x * next.width / Math.max(1, bounds.width),
        y: point.y * next.height / Math.max(1, bounds.height),
      });
      plan.first.point = scale(plan.first.point);
      if (plan.second) plan.second.point = scale(plan.second.point);
      if (secondContact) secondContact = scale(secondContact);
      bean = { ...bean, ...scale(bean) };
      bounds = next;
    }
    const resize = new ResizeObserver(handleResize);
    resize.observe(scene);

    const tick = (now: number) => {
      const dt = last === undefined ? 0 : Math.min(timing.maxFrameSeconds, Math.max(0, (now - last) / 1000));
      last = now;
      const nextAge = age + dt;

      // Integrate up to each strike, apply its impulse, and integrate the
      // remaining fraction of the elapsed frame. This also avoids jumping
      // back into the paw when its retreating animation ends.
      let cursor = age;
      if (!launched && nextAge >= firstAt) {
        bean = launchBean(bean, plan.launch);
        launched = true;
        cursor = firstAt;
      }
      if (launched && plan.second && !secondLaunched && nextAge >= secondAt) {
        bean = advanceBean(bean, bounds, secondAt - cursor);
        secondContact = { x: bean.x, y: bean.y };
        bean = launchBean(bean, randomLaunch(plan.second.edge, random));
        secondLaunched = true;
        cursor = secondAt;
      }
      if (launched) bean = advanceBean(bean, bounds, nextAge - cursor);
      age = nextAge;

      if (age >= finalAt && beanIsSettled(bean)) settledAt ??= age;
      else settledAt = undefined;
      const lifecycle = beanLifecycle(age, finalAt, settledAt);
      if (lifecycle.complete) {
        onComplete(bat.id);
        return;
      }

      beanArt.style.transform = "translate3d(" + bean.x + "px," + bean.y + "px,0) translate(-50%,-50%) rotate(" + bean.angle + "deg)";
      beanArt.style.opacity = String(Math.min(1, age / 0.2) * lifecycle.opacity);
      placePaw(firstPaw, plan.first, bounds,
        pawReach(age, firstAt, timing.approach, timing.firstRetract - firstAt),
        age >= firstAt ? 10 * Math.sin(Math.min(1, (age - firstAt) / 0.18) * Math.PI) : 0);

      if (secondPaw && plan.second) {
        // The second foreleg aims at the actual particle, including its
        // collisions. After impact, its retreat uses the captured position.
        const target = secondContact ?? advanceBean(bean, bounds, Math.max(0, secondAt - age));
        placePaw(secondPaw, { edge: plan.second.edge, point: target }, bounds,
          pawReach(age, secondAt, timing.secondApproach, timing.secondRetract));
      }

      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(frame);
      resize.disconnect();
    };
  }, [bat, onComplete]);

  return (
    <div ref={sceneRef} className={styles.scene} data-double-trouble={bat.doubleTrouble || undefined} aria-hidden="true">
      <span ref={beanRef} className={styles.bean} style={{ backgroundColor: bat.color }} />
      <Paw elementRef={firstRef} />
      {bat.doubleTrouble && <Paw elementRef={secondRef} />}
    </div>
  );
}
