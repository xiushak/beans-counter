"use client";

import Image from "next/image";
import { useEffect, useState } from "react";
import { preload } from "react-dom";
import { pickLine } from "./dialogue";
import styles from "./beansprout-portrait.module.css";

const flopImage = "/delights/beansprout-nap.png";
const loafImage = "/delights/beansprout-loaf.webp";
const napDelay = 3 * 60 * 1000;

function useIdleNap() {
  const [sleeping, setSleeping] = useState(false);

  useEffect(() => {
    const events = ["pointermove", "pointerdown", "keydown", "scroll", "focus"];
    let timer: number;
    function wake() {
      window.clearTimeout(timer);
      setSleeping(false);
      timer = window.setTimeout(() => setSleeping(true), napDelay);
    }
    timer = window.setTimeout(() => setSleeping(true), napDelay);
    for (const event of events) window.addEventListener(event, wake, { passive: true });
    return () => {
      window.clearTimeout(timer);
      for (const event of events) window.removeEventListener(event, wake);
    };
  }, []);

  return sleeping;
}

function petReaction(count: number, bellyUp: boolean) {
  if (count % 10 === 0) return "loaf";
  if (bellyUp) return "swat";
  return count % 3 === 0 ? "flop" : "pet";
}

export function BeansproutPortrait() {
  const sleeping = useIdleNap();
  const [petCount, setPetCount] = useState(0);
  const [reaction, setReaction] = useState<{
    pose: ReturnType<typeof petReaction>;
    text: string;
  }>();
  const loaf = reaction?.pose === "loaf";
  const flopped = sleeping || reaction?.pose === "flop";

  useEffect(() => {
    if (!reaction) return;
    const timer = window.setTimeout(() => setReaction(undefined), loaf ? 4000 : flopped ? 2300 : 1450);
    return () => window.clearTimeout(timer);
  }, [reaction, loaf, flopped]);

  function petBeansprout() {
    if (petCount === 0) preload(flopImage, { as: "image" });
    if (petCount === 8) preload(loafImage, { as: "image" });
    const pose = petReaction(petCount + 1, reaction?.pose === "flop");
    setPetCount(petCount + 1);
    setReaction({ pose, text: pickLine(pose) });
  }

  return (
    <div className={styles.portrait}>
      <button
        type="button"
        className={styles.button}
        aria-label="Pet Beansprout"
        title="Pet Beansprout"
        onClick={petBeansprout}
      >
        <span className={styles.art}>
          {flopped || loaf ? (
            <Image
              className={styles.flop}
              src={loaf ? loafImage : flopImage}
              alt=""
              width={480}
              height={loaf ? 335 : 270}
              loading="eager"
              unoptimized
            />
          ) : (
            <span key={petCount} className={styles.upright} data-pose={reaction?.pose}>
              <Image
                src="/delights/beansprout-portrait.png"
                alt=""
                width={448}
                height={502}
                preload={petCount === 0}
                loading={petCount > 0 ? "eager" : undefined}
                unoptimized
              />
            </span>
          )}
        </span>
        {reaction && (
          <span key={petCount} className={styles.purr} data-flopped={flopped || loaf} aria-hidden="true">
            {reaction.text}
          </span>
        )}
      </button>
      <span className="sr-only" role="status">
        {reaction && `Beansprout: ${reaction.text}`}
      </span>
    </div>
  );
}
