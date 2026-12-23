"use client";

import { useEffect, useRef, useState, type CSSProperties } from "react";
import Image from "next/image";
import { motionPreference } from "../shared/motion";
import {
  dispatchEffect, EGG_TIMING, EFFECT_EVENT, effectDuration, type EffectDetail, type VisualEggId,
} from "./registry";
import { editableShortcutTarget, initialShortcutState, recognizeShortcut, shouldIgnoreShortcut } from "./shortcuts";
import { makeRainParticles } from "./particles";
import styles from "./effects.module.css";

type Visual = {
  id: VisualEggId;
  token: number;
  reduced: boolean;
  particles?: ReturnType<typeof makeRainParticles>;
};

function activeDialog() {
  return Boolean(document.querySelector("dialog[open], [aria-modal='true'], [role='dialog']"));
}

function Rain({ visual }: { visual: Visual }) {
  return <div className={styles.rain} data-reduced={visual.reduced}>
    {visual.particles?.map(particle => (
      <span key={particle.id} className={styles.bean} style={{
        "--bean-color": particle.color,
        "--left": `${particle.left}%`,
        "--size": `${particle.size}px`,
        "--delay": `${particle.delay}ms`,
        "--duration": `${particle.duration}ms`,
        "--drift": `${particle.drift}px`,
        "--rotation": `${particle.rotation}deg`,
      } as CSSProperties} />
    ))}
  </div>;
}

function Zoomies({ reduced }: { reduced: boolean }) {
  return <div className={styles.zoomies} data-reduced={reduced}>
    <span className={styles.runner}>
      <Image src="/delights/beansprout-zoomies.svg" width={230} height={115} alt="" loading="eager" unoptimized draggable={false} />
      <i className={styles.dust} /><i className={styles.dust} /><i className={styles.dust} />
    </span>
  </div>;
}

function Tuna({ reduced }: { reduced: boolean }) {
  return <div className={styles.tuna} data-reduced={reduced}>
    <Image src="/delights/beansprout-tuna.svg" width={100} height={54} alt="" loading="eager" unoptimized draggable={false} />
  </div>;
}

/** Mount once in the dashboard. Visuals are local and bounded; all portrait
 * and paw handlers subscribe to the same typed, in-memory dispatch event. */
export function EasterEggs() {
  const [visuals, setVisuals] = useState<Visual[]>([]);
  const token = useRef(0);

  useEffect(() => {
    let shortcut = initialShortcutState;
    const motion = motionPreference();
    const visualTimers = new Map<VisualEggId, number>();
    const catnipTimers = new Set<number>();
    let catnipUntil = 0;
    let alive = true;

    function clearCatnip() {
      for (const timer of catnipTimers) window.clearTimeout(timer);
      catnipTimers.clear();
      catnipUntil = 0;
    }

    function clearEffects() {
      clearCatnip();
      for (const timer of visualTimers.values()) window.clearTimeout(timer);
      visualTimers.clear();
      setVisuals([]);
    }

    function startVisual(id: VisualEggId) {
      if (document.hidden) return;
      window.clearTimeout(visualTimers.get(id));
      const reduced = motion.matches;
      const currentToken = ++token.current;
      const visual: Visual = { id, token: currentToken, reduced,
        particles: id === "beans" ? makeRainParticles(Math.random, reduced ? 7 : EGG_TIMING.beanCount) : undefined };
      setVisuals(current => [...current.filter(item => item.id !== id), visual]);
      visualTimers.set(id, window.setTimeout(() => {
        setVisuals(current => current.filter(item => item.token !== currentToken));
        visualTimers.delete(id);
      }, reduced ? EGG_TIMING.reducedMotionMs : effectDuration(id)));
    }

    function catnipAfter(delay: number, action: () => void) {
      const timer = window.setTimeout(() => {
        catnipTimers.delete(timer);
        if (document.hidden || activeDialog()) {
          dispatchEffect("stop", true);
          return;
        }
        if (performance.now() < catnipUntil) action();
      }, delay);
      catnipTimers.add(timer);
    }

    function catnip() {
      if (catnipUntil > performance.now()) return;
      if (motion.matches) {
        startVisual("beans");
        return;
      }
      clearCatnip();
      const duration = effectDuration("catnip");
      catnipUntil = performance.now() + duration;
      startVisual("zoomies");
      startVisual("beans");
      for (let elapsed = 0; elapsed < duration - 600; elapsed += EGG_TIMING.catnipPawIntervalMs) {
        catnipAfter(elapsed, () => dispatchEffect("bb", true));
      }
      catnipAfter(4400, () => startVisual("zoomies"));
      catnipAfter(5200, () => startVisual("beans"));
      // A hard deadline includes any effect that was still playing.
      const stopTimer = window.setTimeout(() => {
        dispatchEffect("stop", true);
      }, duration);
      catnipTimers.add(stopTimer);
    }

    function handleEffect(event: Event) {
      if (document.hidden && (event as CustomEvent<EffectDetail>).detail?.id !== "stop") return;
      const detail = (event as CustomEvent<EffectDetail>).detail;
      if (!detail) return;
      switch (detail.id) {
        case "zoomies":
        case "beans":
        case "tuna":
          startVisual(detail.id);
          break;
        case "catnip":
          catnip();
          break;
        case "stop":
          clearEffects();
          break;
      }
    }

    function resetShortcut() { shortcut = initialShortcutState; }

    function handleKey(event: KeyboardEvent) {
      if (event.key === "Escape") {
        resetShortcut();
        // Also clear independent paws and overloads, without stealing Escape
        // from an open transaction or review dialog.
        if (visualTimers.size || catnipUntil || !activeDialog()) dispatchEffect("stop");
        return;
      }
      if (shouldIgnoreShortcut(event,
          editableShortcutTarget(event.target) || editableShortcutTarget(document.activeElement),
          activeDialog())) {
        // A held key should never extend or replay an unfinished sequence.
        if (!event.repeat) resetShortcut();
        return;
      }
      const next = recognizeShortcut(shortcut, event.key, event.timeStamp);
      shortcut = next.state;
      if (next.effect) {
        const effect = next.effect;
        // Run after synchronous activity/wake listeners, including sleep.
        queueMicrotask(() => {
          if (alive && !document.hidden) dispatchEffect(effect);
        });
      }
    }

    function visibilityChanged() {
      resetShortcut();
      if (document.hidden) dispatchEffect("stop", true);
    }
    function motionChanged() {
      if (motion.matches) dispatchEffect("stop", true);
    }

    window.addEventListener("keydown", handleKey);
    window.addEventListener("blur", resetShortcut);
    window.addEventListener(EFFECT_EVENT, handleEffect);
    document.addEventListener("visibilitychange", visibilityChanged);
    motion.addEventListener("change", motionChanged);
    return () => {
      alive = false;
      for (const timer of visualTimers.values()) window.clearTimeout(timer);
      clearCatnip();
      resetShortcut();
      window.removeEventListener("keydown", handleKey);
      window.removeEventListener("blur", resetShortcut);
      window.removeEventListener(EFFECT_EVENT, handleEffect);
      document.removeEventListener("visibilitychange", visibilityChanged);
      motion.removeEventListener("change", motionChanged);
    };
  }, []);

  if (!visuals.length) return null;
  return (
    <div className={styles.overlay} aria-hidden="true">
      {visuals.map(visual => {
        switch (visual.id) {
          case "zoomies": return <Zoomies key={visual.token} reduced={visual.reduced} />;
          case "tuna": return <Tuna key={visual.token} reduced={visual.reduced} />;
          case "beans": return <Rain key={visual.token} visual={visual} />;
        }
      })}
    </div>
  );
}
