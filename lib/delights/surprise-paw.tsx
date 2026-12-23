"use client";

import { useCallback, useEffect, useRef, useState, type CSSProperties } from "react";
import tail from "./tail.module.css";
import styles from "./surprise-paw.module.css";

const colors = ["#f6ad79", "#a3d8a0", "#f5cf69", "#ed94ac", "#bca9fc", "#83d8df"];

function randomBat(id: number) {
  // Rotate the entire scene so the local positive Y axis always points inward.
  const edge = Math.floor(Math.random() * 4);
  const position = `calc(50px + (100% - 100px) * ${Math.random()})`;
  const style = {
    left: [position, "100%", position, "0%"][edge],
    top: ["0%", position, "100%", position][edge],
    transform: `translate(-50%, -50%) rotate(${edge * 90}deg) translateY(30px) scaleX(${Math.random() < 0.5 ? -1 : 1})`,
    "--across": `-${24 + Math.random() * 68}px`,
    "--inward": `${12 + Math.random() * 78}px`,
  } as CSSProperties;
  return { id, style, color: colors[Math.floor(Math.random() * colors.length)] };
}

export function SurprisePaw() {
  const [bats, setBats] = useState<ReturnType<typeof randomBat>[]>([]);

  const nextId = useRef(0);

  const launch = useCallback(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches ||
        document.hidden || document.querySelector("dialog[open]")) return;
    const bat = randomBat(nextId.current++);
    setBats(current => [...current, bat]);
  }, []);

  function tapTail(button: HTMLButtonElement) {
    launch();
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    button.getAnimations().find(animation => animation.id === "tap-wiggle")?.cancel();
    button.animate(
      [0, -16, 12, -9, 5, 0].map(angle => ({ rotate: `${angle}deg` })),
      { id: "tap-wiggle", duration: 650, easing: "ease-in-out" },
    );
  }

  useEffect(() => {
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
    let firstTap: number | undefined;

    function resetTap() {
      firstTap = undefined;
    }

    function keyDown(event: KeyboardEvent) {
      const target = event.target;
      if (event.key.toLowerCase() !== "b" || event.repeat || event.isComposing ||
          event.altKey || event.ctrlKey || event.metaKey || event.shiftKey || event.defaultPrevented ||
          (target instanceof HTMLElement && (target.isContentEditable ||
            target.closest('input, textarea, select, [role="textbox"], [role="combobox"]')))) {
        resetTap();
        return;
      }

      if (firstTap !== undefined && event.timeStamp - firstTap <= 400) {
        resetTap();
        launch();
      } else {
        firstTap = event.timeStamp;
      }
    }

    function motionChanged() {
      if (reduced.matches) setBats([]);
    }

    const first = window.setTimeout(launch, 7000);
    const interval = window.setInterval(launch, 43000);
    window.addEventListener("keydown", keyDown);
    window.addEventListener("blur", resetTap);
    reduced.addEventListener("change", motionChanged);
    return () => {
      window.clearTimeout(first);
      window.clearInterval(interval);
      window.removeEventListener("keydown", keyDown);
      window.removeEventListener("blur", resetTap);
      reduced.removeEventListener("change", motionChanged);
    };
  }, [launch]);

  return (
    <>
      <button
        type="button"
        className={tail.trigger}
        aria-label="Wiggle Beansprout’s tail and summon a paw"
        onClick={event => tapTail(event.currentTarget)}
      />
      {bats.map(({ id, style, color }) => (
        <svg key={id} className={styles.peek} style={style} viewBox="0 0 100 60" aria-hidden="true">
          <g className={styles.bean} onAnimationEnd={() => setBats(current => current.filter(bat => bat.id !== id))}>
            <ellipse cx="48" cy="37" rx="6" ry="9" fill={color} />
            <path d="M48 29c-6 6 6 10 0 16" stroke="#302a28" strokeOpacity=".55" fill="none" />
          </g>
          <g className={styles.leg} stroke="#483a34" strokeWidth="1.6" strokeLinejoin="round">
            <path d="M66 -45h28v76H66Z" fill="#aa9b90" />
            <path d="M66 3l16 4-16 3m28 3-15 4 15 3" fill="#665852" />
            <path d="M66 25q6 4 12 0t16 1c12 28-36 30-31 7Z" fill="#fff6e8" />
            <path d="M74 46q-3-4 0-8m9 8q-2-4 0-8" fill="none" strokeLinecap="round" />
          </g>
        </svg>
      ))}
    </>
  );
}
