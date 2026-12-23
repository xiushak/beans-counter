"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { subscriptionEggs, type SubscriptionEggId } from "../easter-eggs/registry";
import { useSecretMenu } from "../easter-eggs/secret-menu";
import { activeDialog, listenForShortcuts } from "../easter-eggs/shortcuts";
import { canAnimateDelights, motionPreference } from "../shared/motion";
import { CalendarLookout } from "./calendar-lookout";
import { countPets, nextDelivery, type Delivery, officeCollection, officeTiming } from "./procedures";

function observeMotion(update: () => void) {
  const media = motionPreference();
  media.addEventListener("change", update);
  document.addEventListener("visibilitychange", update);
  return () => {
    media.removeEventListener("change", update);
    document.removeEventListener("visibilitychange", update);
  };
}

export function useOfficeMotion() {
  return useSyncExternalStore(observeMotion, canAnimateDelights, () => false);
}

// This component deliberately has no access to the schedule or save handlers.
export function Keeper({ motion }: { motion: boolean }) {
  const [effect, setEffect] = useState<SubscriptionEggId | null>(null);
  const [delivery, setDelivery] = useState<Delivery | null>(null);
  const stage = useRef<HTMLDivElement>(null);
  const [pet] = useState(countPets);
  const dismiss = useCallback(() => setEffect(null), []);
  const collection = useMemo(() => officeCollection(id => {
    if (document.hidden) return;
    if (id === "tuna") setDelivery(nextDelivery);
    setEffect(id);
  }), []);

  useEffect(() => {
    if (!effect || !stage.current) return;
    // A keyboard shortcut can originate far below the schedule header.
    const bounds = stage.current.getBoundingClientRect();
    if (bounds.bottom <= 0 || bounds.top >= window.innerHeight) {
      stage.current.scrollIntoView({ block: "nearest", behavior: "instant" });
    }
  }, [effect, delivery]);

  const { triggerProps, menu } = useSecretMenu(() => {
    if (pet(performance.now())) collection.dispatch("nine");
  }, collection);

  useEffect(() => {
    function onVisibility() {
      if (document.hidden) dismiss();
    }
    const unsubscribe = listenForShortcuts(collection, () => {
      if (!activeDialog()) dismiss();
    });
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      unsubscribe();
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [collection, dismiss]);

  const durationMs = motion
    ? subscriptionEggs.find(egg => egg.id === effect)?.durationMs ?? 0
    : officeTiming.reducedMs;
  useEffect(() => {
    if (!effect) return;
    const timer = window.setTimeout(dismiss, durationMs);
    return () => window.clearTimeout(timer);
  }, [effect, delivery, durationMs, dismiss]);

  return <div ref={stage}>
    <CalendarLookout buttonProps={triggerProps} onCalendar={() => collection.dispatch("calendar")}
      delivery={delivery ?? "tuna"} effect={effect} motion={motion} idle={motion && !effect && !menu}
      durationMs={durationMs} onDismiss={dismiss} />
    {menu}
  </div>;
}
