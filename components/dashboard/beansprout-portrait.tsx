"use client";

import Image from "next/image";
import { useEffect, useState } from "react";
import { preload } from "react-dom";
import styles from "./beansprout-portrait.module.css";

const flopImage = "/beansprout-nap.png";
const petReactions = [
  { text: "Purr!", announcement: "Beansprout leans in and purrs.", flopped: false },
  { text: "Meow!", announcement: "Beansprout meows.", flopped: false },
  { text: "Flop!", announcement: "Beansprout flops belly-up.", flopped: true },
];

export function BeansproutPortrait() {
  const [petCount, setPetCount] = useState(0);
  const [finishedPet, setFinishedPet] = useState(0);
  const reaction = petCount > finishedPet ? petReactions[(petCount - 1) % petReactions.length] : undefined;
  const flopped = reaction?.flopped ?? false;

  useEffect(() => {
    if (!reaction) return;
    const timer = window.setTimeout(() => setFinishedPet(petCount), reaction.flopped ? 2300 : 1450);
    return () => window.clearTimeout(timer);
  }, [petCount, reaction]);

  function petBeansprout() {
    if (petCount === 0) preload(flopImage, { as: "image" });
    setPetCount((count) => count + 1);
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
          {flopped ? (
            <Image
              className={styles.flop}
              src={flopImage}
              alt=""
              width={480}
              height={270}
              loading="eager"
              unoptimized
            />
          ) : (
            <span key={petCount} className={styles.upright} data-petted={Boolean(reaction)}>
              <Image
                src="/beansprout-portrait.png"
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
          <span key={petCount} className={styles.purr} data-flopped={flopped} aria-hidden="true">
            {reaction.text}
          </span>
        )}
      </button>
      <span className="sr-only" role="status">
        {reaction?.announcement}
      </span>
    </div>
  );
}
