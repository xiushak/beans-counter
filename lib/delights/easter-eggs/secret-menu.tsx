"use client";

import { useCallback, useEffect, useId, useRef, useState, type MouseEvent as ReactMouse, type PointerEvent as ReactPointer, type KeyboardEvent as ReactKey } from "react";
import { createPortal } from "react-dom";
import { EGG_TIMING, type EggCollection } from "./registry";
import { withinLongPressTravel } from "./long-press";
import styles from "./secret-menu.module.css";

/** Long-press or Shift+Enter on the portrait. The hook owns click suppression
 * so interacting with the menu never also pets Beansprout. */
export function useSecretMenu<Id extends string>(pet: () => void, collection: EggCollection<Id>) {
  const [open, setOpen] = useState(false);
  const panelId = useId();
  const portraitRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const firstActionRef = useRef<HTMLButtonElement>(null);
  const pressTimer = useRef<number | undefined>(undefined);
  const press = useRef<{ pointer: number; x: number; y: number } | undefined>(undefined);
  const suppressClick = useRef(false);

  const cancelPress = useCallback(() => {
    window.clearTimeout(pressTimer.current);
    pressTimer.current = undefined;
    press.current = undefined;
  }, []);

  const close = useCallback((restoreFocus: boolean) => {
    cancelPress();
    setOpen(false);
    if (restoreFocus) portraitRef.current?.focus({ preventScroll: true });
  }, [cancelPress]);

  useEffect(() => {
    // Scroll events include ancestor scrollers (capture); they invalidate an
    // in-progress long-press even before the browser emits pointercancel.
    window.addEventListener("scroll", cancelPress, { passive: true, capture: true });
    window.addEventListener("blur", cancelPress);
    return () => {
      cancelPress();
      window.removeEventListener("scroll", cancelPress, true);
      window.removeEventListener("blur", cancelPress);
    };
  }, [cancelPress]);

  useEffect(() => {
    if (!open) return;
    firstActionRef.current?.focus({ preventScroll: true });

    function outside(event: PointerEvent) {
      const target = event.target;
      if (target instanceof Node &&
          !panelRef.current?.contains(target) && !portraitRef.current?.contains(target)) close(false);
    }
    function onEscape(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault();
        close(true);
      }
    }
    document.addEventListener("pointerdown", outside, true);
    document.addEventListener("keydown", onEscape);
    return () => {
      document.removeEventListener("pointerdown", outside, true);
      document.removeEventListener("keydown", onEscape);
    };
  }, [open, close]);

  function showMenu() {
    cancelPress();
    setOpen(true);
  }

  function pointerDown(event: ReactPointer<HTMLButtonElement>) {
    cancelPress();
    suppressClick.current = false;
    if (event.button !== 0 || !event.isPrimary || open) return;
    press.current = { pointer: event.pointerId, x: event.clientX, y: event.clientY };
    pressTimer.current = window.setTimeout(() => {
      if (!press.current || document.querySelector("dialog[open], [aria-modal='true']")) return;
      suppressClick.current = true;
      showMenu();
    }, EGG_TIMING.longPressMs);
  }
  function pointerMove(event: ReactPointer<HTMLButtonElement>) {
    const current = press.current;
    if (current?.pointer === event.pointerId &&
        !withinLongPressTravel(current, { x: event.clientX, y: event.clientY })) {
      suppressClick.current = true;
      cancelPress();
    }
  }
  function click(event: ReactMouse<HTMLButtonElement>) {
    if (suppressClick.current && event.detail !== 0) {
      suppressClick.current = false;
      event.preventDefault();
      return;
    }
    if (open) close(true);
    else pet();
  }
  function keyDown(event: ReactKey<HTMLButtonElement>) {
    if (event.key === "Enter" && event.shiftKey && !event.repeat &&
        !event.altKey && !event.ctrlKey && !event.metaKey) {
      event.preventDefault();
      event.stopPropagation();
      showMenu();
    }
  }
  function contextMenu(event: ReactMouse<HTMLButtonElement>) {
    // Touch browsers may synthesize a context menu before pointerup. Keep
    // the real activation tied to our own gesture timer.
    event.preventDefault();
    if (!press.current && event.button === 2 && !open && !suppressClick.current) showMenu();
  }
  function select(id: Id) {
    close(true);
    // Restore focus before dispatch, so a selected nap isn't immediately
    // interrupted by the focus event or the activating click.
    queueMicrotask(() => collection.dispatch(id));
  }

  const menu = open ? createPortal(
    <div ref={panelRef} className={styles.panel} id={panelId} role="dialog" aria-label="Beansprout’s secret menu">
      <div className={styles.header}>
        <h2>Beansprout’s Secret Menu</h2>
        <button type="button" className={styles.close} onClick={() => close(true)} aria-label="Close secret menu">×</button>
      </div>
      <div className={styles.actions}>
        {collection.entries.map((egg, index) => (
          <button key={egg.id} ref={index === 0 ? firstActionRef : undefined} type="button" className={styles.action}
            onClick={() => select(egg.id)}>
            <span>
              <strong>{egg.name}</strong>
              <small>{egg.description}</small>
            </span>
            <kbd>{egg.shortcut}</kbd>
          </button>
        ))}
      </div>
    </div>,
    document.body,
  ) : null;

  const triggerProps = {
    ref: portraitRef,
    onPointerDown: pointerDown,
    onPointerMove: pointerMove,
    onPointerUp: cancelPress,
    onPointerCancel: cancelPress,
    onPointerLeave: cancelPress,
    onClick: click,
    onKeyDown: keyDown,
    onContextMenu: contextMenu,
    "aria-haspopup": "dialog" as const,
    "aria-expanded": open,
    "aria-controls": open ? panelId : undefined,
    "aria-keyshortcuts": "Shift+Enter",
    title: "Pet Beansprout · Hold or Shift+Enter for her secret menu",
  };
  return { triggerProps, menu };
}
