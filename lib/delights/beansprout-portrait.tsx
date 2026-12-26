"use client";

import { classicCollection } from "./easter-eggs/registry";
import { ThemeImage } from "@/lib/themes/provider";
import type { CSSProperties } from "react";
import { useSecretMenu } from "./easter-eggs/secret-menu";
import { usePortraitReactions } from "./portrait/use-portrait-reactions";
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
            <ThemeImage
              className={styles.flop}
              art={loaf ? "loaf" : "nap"}
              alt=""
              width={480}
              height={loaf ? 335 : 270}
              loading="eager"
            />
          ) : sideEye ? (
            <span key={serial} className={styles.wake}>
              <ThemeImage className={styles.wakingNap} art="nap" alt="" width={480} height={270} />
              <ThemeImage className={styles.sideEye} art="side-eye" alt="" width={240} height={219} />
            </span>
          ) : sprite ? (
            <span key={serial} className={styles.sprite} data-sprite={sprite} />
          ) : (
            <span key={serial} className={styles.upright} data-pose={pose}>
              <ThemeImage
                art="portrait"
                alt=""
                width={448}
                height={502}
                preload={serial === 0}
                loading={serial > 0 ? "eager" : undefined}

                draggable={false}
              />
              {pose === "boop" && <ThemeImage className={styles.heart} art="heart" alt="" width={40} height={40} />}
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
