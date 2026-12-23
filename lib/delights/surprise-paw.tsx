"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { pickLine } from "./dialogue";
import { EFFECT_EVENT, type EffectDetail } from "./easter-eggs/registry";
import { BatScene, type BatSpec } from "./paws/bat-scene";
import { beanColors, pawConfig } from "./paws/paw-config";
import { chooseDoubleTrouble, chooseElusiveTail, chooseOverloadLeft, recordPawTrigger, type TriggerHistory } from "./paws/triggers";
import { canAnimateDelights, motionPreference } from "./shared/motion";
import tail from "./tail.module.css";
import styles from "./surprise-paw.module.css";

function buttonWiggle(button: HTMLButtonElement) {
  button.getAnimations().find(animation => animation.id === "tap-wiggle")?.cancel();
  button.animate(
    [0, -16, 12, -9, 5, 0].map(angle => ({ rotate: angle + "deg" })),
    { id: "tap-wiggle", duration: pawConfig.tailWiggleDuration, easing: "ease-in-out" },
  );
}

export function SurprisePaw() {
  const [bats, setBats] = useState<BatSpec[]>([]);
  const [overload, setOverload] = useState<{ line: string; left: number }>();
  const [away, setAway] = useState(false);
  const [paused, setPaused] = useState(false);
  const nextId = useRef(0);
  const history = useRef<TriggerHistory>({ recent: [] });
  const overloadTimer = useRef(0);
  const awayTimer = useRef(0);
  const tailRef = useRef<HTMLButtonElement>(null);

  const removeBat = useCallback((id: number) => {
    setBats(current => current.filter(bat => bat.id !== id));
  }, []);

  const stop = useCallback(() => {
    window.clearTimeout(overloadTimer.current);
    window.clearTimeout(awayTimer.current);
    history.current = { recent: [], lastOverload: history.current.lastOverload };
    tailRef.current?.getAnimations().find(animation => animation.id === "tap-wiggle")?.cancel();
    setBats([]);
    setOverload(undefined);
    setAway(false);
  }, []);

  const launch = useCallback((automatic = false) => {
    if (!canAnimateDelights() || document.querySelector("dialog[open], [aria-modal='true']")) return;

    const trigger = recordPawTrigger(history.current, performance.now(), automatic);
    history.current = trigger.history;
    const count = trigger.overload ? 1 + pawConfig.overload.extraBats : 1;
    const additions: BatSpec[] = Array.from({ length: count }, (_, index) => ({
      id: nextId.current++,
      seed: Math.floor(Math.random() * 4294967296),
      color: beanColors[Math.floor(Math.random() * beanColors.length)],
      // Extras stay simple, so overload can't cascade or crowd the card.
      doubleTrouble: index === 0 && chooseDoubleTrouble(),
    }));
    setBats(current => [...current, ...additions].slice(-pawConfig.maxActiveBats));

    if (trigger.overload) {
      setOverload({ line: pickLine("overload"), left: chooseOverloadLeft() });
      window.clearTimeout(overloadTimer.current);
      overloadTimer.current = window.setTimeout(() => setOverload(undefined), pawConfig.overload.duration);
    }
  }, []);

  function resetTail() {
    window.clearTimeout(awayTimer.current);
    setAway(false);
  }

  function tapTail(button: HTMLButtonElement, keyboardActivation: boolean) {
    if (!canAnimateDelights()) return;
    launch();
    buttonWiggle(button);
    if (away) {
      resetTail();
      return;
    }
    // The tail never evades a keyboard activation or a visible focus ring.
    if (!keyboardActivation && !button.matches(":focus-visible") && chooseElusiveTail()) {
      setAway(true);
      awayTimer.current = window.setTimeout(resetTail, pawConfig.elusiveTailDuration);
    }
  }

  useEffect(() => {
    const reduced = motionPreference();
    function motionChanged() {
      if (reduced.matches) stop();
    }
    function visibilityChanged() {
      setPaused(document.hidden);
      if (document.hidden) stop();
    }
    function effectActivated(event: Event) {
      const { id, automatic } = (event as CustomEvent<EffectDetail>).detail ?? {};
      if (id === "bb") launch(automatic === true);
      else if (id === "stop") stop();
      else if (id === "catnip" && canAnimateDelights() && tailRef.current) buttonWiggle(tailRef.current);
    }

    const first = window.setTimeout(() => launch(true), pawConfig.firstAutomaticDelay);
    const interval = window.setInterval(() => launch(true), pawConfig.automaticInterval);
    window.addEventListener(EFFECT_EVENT, effectActivated);
    reduced.addEventListener("change", motionChanged);
    document.addEventListener("visibilitychange", visibilityChanged);
    return () => {
      window.clearTimeout(first);
      window.clearInterval(interval);
      window.clearTimeout(overloadTimer.current);
      window.clearTimeout(awayTimer.current);
      window.removeEventListener(EFFECT_EVENT, effectActivated);
      reduced.removeEventListener("change", motionChanged);
      document.removeEventListener("visibilitychange", visibilityChanged);
    };
  }, [launch, stop]);

  return (
    <>
      <button
        ref={tailRef}
        type="button"
        className={tail.trigger}
        data-tail-away={away || undefined}
        data-paused={paused || undefined}
        aria-label="Wiggle Beansprout’s tail and summon a paw"
        onClick={event => tapTail(event.currentTarget, event.detail === 0)}
        onFocus={event => {
          if (event.currentTarget.matches(":focus-visible")) resetTail();
        }}
      />
      {bats.map(bat => <BatScene key={bat.id} bat={bat} onComplete={removeBat} />)}
      {overload && (
        <div className={styles.overload} style={{ insetInlineStart: `${overload.left}%` }} aria-hidden="true">
          <span className={styles.overloadLine}>{overload.line}</span>
          <span className={styles.overloadHead} />
        </div>
      )}
    </>
  );
}
