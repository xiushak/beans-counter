"use client";

import { classicCollection } from "./easter-eggs/registry";
import Image from "next/image";
import type { CSSProperties } from "react";
import { useSecretMenu } from "./easter-eggs/secret-menu";
import { portraitArtwork, usePortraitReactions } from "./portrait/use-portrait-reactions";
import { reactionConfig, type Pose } from "./portrait/reactions";
import styles from "./beansprout-portrait.module.css";

const poseSprite = {
  stretch: "stretch", yawn: "yawn", grooming: "grooming", blep: "blep",
} as const;

const announcedPoses = new Set<Pose>([
  "pet", "flop", "swat", "loaf", "meow", "pspsps", "boop", "tuna", "egg", "yogurt", "catnip",
]);

export function BeansproutPortrait({ filterKey, sideBubble = false }: { filterKey?: string; sideBubble?: boolean }) {
  const { reaction, petBeansprout } = usePortraitReactions(filterKey);
  const { triggerProps, menu } = useSecretMenu(petBeansprout, classicCollection);
  const { pose, serial, text } = reaction;
  const restingInBox = pose === "flop" || pose === "sleeping";
  const loaf = pose === "loaf";
  const sideEye = pose === "napInterrupted";
  const sprite = pose in poseSprite ? poseSprite[pose as keyof typeof poseSprite] : undefined;
  const duration = { "--pose-duration": `${reactionConfig[pose].durationMs}ms` } as CSSProperties;

  return (
    <div className={styles.portrait} data-reaction={pose} data-side={sideBubble}>
      <button
        {...triggerProps}
        type="button"
        className={styles.button}
        aria-label="Pet Beansprout"
        style={duration}
      >
        <span className={styles.art} aria-hidden="true">
          {restingInBox || loaf ? (
            <Image
              className={styles.flop}
              src={loaf ? portraitArtwork.loaf : portraitArtwork.flop}
              alt=""
              width={480}
              height={loaf ? 335 : 270}
              loading="eager"
              unoptimized
            />
          ) : sideEye ? (
            <span key={serial} className={styles.wake}>
              <Image className={styles.wakingNap} src={portraitArtwork.flop} alt="" width={480} height={270} unoptimized />
              <Image className={styles.sideEye} src={portraitArtwork.sideEye} alt="" width={240} height={219} unoptimized />
            </span>
          ) : sprite ? (
            <span key={serial} className={styles.sprite} data-sprite={sprite} />
          ) : (
            <span key={serial} className={styles.upright} data-pose={pose}>
              <Image
                src={portraitArtwork.upright}
                alt=""
                width={448}
                height={502}
                preload={serial === 0}
                loading={serial > 0 ? "eager" : undefined}
                unoptimized
                draggable={false}
              />
              {pose === "boop" && <svg filter="url(#bean-watercolor)" className={styles.heart} viewBox="0 0 40 40" aria-hidden="true"><path d="M20 34C7 25 3 20 5 12c3-9 13-8 15-1 3-7 13-8 15 1 2 8-2 13-15 22Z" fill="url(#bean-clay)" stroke="#894d55" strokeWidth="1.5"/></svg>}
            </span>
          )}
          {pose === "demands" && <span className={styles.sign} key={serial}>{text}</span>}
        </span>
        {text && pose !== "demands" && (
          <span key={serial} className={styles.purr} data-flopped={restingInBox || loaf} data-side-eye={sideEye} aria-hidden="true">
            {text}
          </span>
        )}
      </button>
      {menu}
      <span className="sr-only" role="status">
        {text && announcedPoses.has(pose) && `Beansprout: ${text}`}
      </span>
    </div>
  );
}
