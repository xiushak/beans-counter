"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { preload } from "react-dom";
import { pickLine } from "../dialogue";
import {
  canInterrupt, idlePose, localDateKey, nextAfterReaction, nextIdleCheckMs, petPose,
  portraitConfig, reactionConfig, reactionForActivity, restReaction, shouldMorningStretch,
  type Pose, type Reaction,
} from "./reactions";

export const portraitArtwork = {
  upright: "/delights/beansprout-portrait.png",
  flop: "/delights/beansprout-nap.png",
  loaf: "/delights/beansprout-loaf.webp",
  sideEye: "/delights/beansprout-side-eye.png",
} as const;

const shortcutPoses: Readonly<Record<string, Pose>> = {
  loaf: "loaf", meow: "meow", pspsps: "pspsps", tuna: "tuna", egg: "egg", yogurt: "yogurt",
  catnip: "catnip", sleep: "sleeping", boop: "boop",
};

let stretchedDuringSession: string | null = null;

export function usePortraitReactions(filterKey?: string) {
  const [reaction, setReaction] = useState<Reaction>(restReaction);
  const current = useRef<Reaction>(restReaction);
  const transitionTimer = useRef<number | undefined>(undefined);
  const serial = useRef(0);
  const petCount = useRef(0);
  const previousLine = useRef<string | undefined>(undefined);

  const publish = useCallback((pose: Pose, text?: string) => {
    window.clearTimeout(transitionTimer.current);
    const next = { pose, text, serial: ++serial.current };
    current.current = next;
    setReaction(next);
    const { durationMs } = reactionConfig[pose];
    if (durationMs > 0) {
      transitionTimer.current = window.setTimeout(() => {
        if (current.current.serial !== next.serial) return;
        const resting = { pose: nextAfterReaction(pose), serial: ++serial.current };
        current.current = resting;
        setReaction(resting);
      }, durationMs);
    }
  }, []);

  const begin = useCallback((pose: Pose) => {
    if (!canInterrupt(current.current.pose, pose)) return false;
    const text = pose === "rest" || pose === "sleeping" ? undefined : pickLine(pose, Math.random, previousLine.current);
    if (text) previousLine.current = text;
    publish(pose, text);
    return true;
  }, [publish]);

  useEffect(() => {
    let lastActivityAt = Date.now();
    let idleTimer: number | undefined;
    let lastPointer: { x: number; y: number } | undefined;

    function morningStretch() {
      if (document.hidden || current.current.pose !== "rest" || document.querySelector("dialog[open]")) return;
      const date = new Date();
      let lastDate = stretchedDuringSession;
      try {
        lastDate = localStorage.getItem(portraitConfig.sleepStorageKey) ?? lastDate;
      } catch { /* Storage may be blocked; retain the in-memory date. */ }
      if (!shouldMorningStretch(date, lastDate) || !begin("stretch")) return;
      stretchedDuringSession = localDateKey(date);
      try { localStorage.setItem(portraitConfig.sleepStorageKey, stretchedDuringSession); }
      catch { /* Still once per session without storage. */ }
    }

    function scheduleIdle(delayMs?: number) {
      window.clearTimeout(idleTimer);
      if (document.hidden || current.current.pose === "sleeping") return;
      idleTimer = window.setTimeout(checkIdle, delayMs ?? nextIdleCheckMs(lastActivityAt, Date.now()));
    }

    function checkIdle() {
      if (document.hidden || current.current.pose === "sleeping") return;
      if (document.querySelector("dialog[open]")) {
        scheduleIdle(portraitConfig.idleCheckMs);
        return;
      }
      const quietFor = Date.now() - lastActivityAt;
      if (quietFor >= portraitConfig.napDelayMs - reactionConfig.yawn.durationMs) {
        if (current.current.pose === "yawn" || begin("yawn")) return;
        scheduleIdle(portraitConfig.idleCheckMs);
        return;
      }
      if (quietFor >= portraitConfig.quietForMs && current.current.pose === "rest") {
        const pose = idlePose();
        if (pose) begin(pose);
      }
      scheduleIdle();
    }

    function activity(event: Event) {
      // Pointer jitter is not enough to wake a genuinely sleeping cat.
      if (event instanceof PointerEvent && event.type === "pointermove") {
        const { clientX: x, clientY: y } = event;
        if (lastPointer && Math.hypot(x - lastPointer.x, y - lastPointer.y) < portraitConfig.napWakeMovementPx) return;
        lastPointer = { x, y };
      }
      if (document.hidden) return;
      lastActivityAt = Date.now();
      const pose = reactionForActivity(current.current.pose);
      if (pose === "napInterrupted") begin(pose);
      if (pose === "rest") publish("rest");
      // No need to arm a fresh timer for every pointer frame: the existing
      // check compares against the most recent activity timestamp.
      if (pose) scheduleIdle();
    }

    function effect(event: Event) {
      const id: unknown = (event as CustomEvent<{ id?: unknown }>).detail?.id;
      if (typeof id !== "string") return;
      if (id === "stop") {
        if (current.current.pose === "catnip") publish("rest");
        return;
      }
      if (!Object.hasOwn(shortcutPoses, id) || document.hidden) return;
      const pose = shortcutPoses[id];
      if (begin(pose)) {
        lastActivityAt = Date.now();
        scheduleIdle();
      }
    }

    function visibility() {
      if (document.hidden) {
        window.clearTimeout(idleTimer);
        if (current.current.pose !== "rest" && current.current.pose !== "sleeping") publish("rest");
        return;
      }
      lastActivityAt = Date.now();
      morningStretch();
      scheduleIdle();
    }

    const events = ["pointermove", "pointerdown", "keydown", "scroll", "focus"];
    for (const event of events) window.addEventListener(event, activity, { passive: true, capture: true });
    window.addEventListener("beansprout:effect", effect);
    document.addEventListener("visibilitychange", visibility);
    const morningTimer = window.setTimeout(morningStretch, portraitConfig.morningDelayMs);
    scheduleIdle();

    return () => {
      window.clearTimeout(morningTimer);
      window.clearTimeout(idleTimer);
      window.clearTimeout(transitionTimer.current);
      for (const event of events) window.removeEventListener(event, activity, true);
      window.removeEventListener("beansprout:effect", effect);
      document.removeEventListener("visibilitychange", visibility);
    };
  }, [begin, publish]);

  const previousFilter = useRef(filterKey);
  useEffect(() => {
    if (previousFilter.current === filterKey) return;
    previousFilter.current = filterKey;
    // This is a genuine server-filter change, not an initial hydration render.
    const timer = window.setTimeout(() => begin("headTilt"), 0);
    return () => window.clearTimeout(timer);
  }, [filterKey, begin]);

  const petBeansprout = useCallback(() => {
    if (current.current.pose === "sleeping") {
      begin("napInterrupted");
      return;
    }
    if (current.current.pose === "napInterrupted") return;
    if (petCount.current === 0) preload(portraitArtwork.flop, { as: "image" });
    if (petCount.current === portraitConfig.rareLoafEvery - 2) preload(portraitArtwork.loaf, { as: "image" });
    const next = petPose(petCount.current + 1, current.current.pose);
    if (begin(next)) petCount.current += 1;
  }, [begin]);

  return { reaction, petBeansprout };
}
