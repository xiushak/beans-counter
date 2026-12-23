import { easterEggs, EGG_TIMING, type EggCollection } from "./registry";

export type ShortcutState = { buffer: string; lastAt: number };
export const initialShortcutState: ShortcutState = { buffer: "", lastAt: 0 };

const doubleTapShortcut = easterEggs.find(egg => egg.id === "bb")!.shortcut;

export type ShortcutKey = Pick<KeyboardEvent, "key" | "repeat" | "isComposing" | "altKey" | "ctrlKey" | "metaKey" | "shiftKey" | "defaultPrevented">;

export function shouldIgnoreShortcut(event: ShortcutKey, isEditing: boolean, dialogOpen: boolean) {
  return isEditing || dialogOpen || event.repeat || event.isComposing || event.altKey ||
    event.ctrlKey || event.metaKey || event.shiftKey || event.defaultPrevented;
}

// Pure, bounded recognizer. Incomplete prefixes only; no typed characters go
// to any other module, persistence, diagnostics or server.
export function recognizeIn<Id extends string>(
  entries: EggCollection<Id>["entries"], state: ShortcutState, key: string, at: number,
): { state: ShortcutState; effect?: Id } {
  const maxLength = Math.max(...entries.map(egg => egg.shortcut.length));
  if (!/^[a-z]$/i.test(key)) return { state: initialShortcutState };

  const letter = key.toLowerCase();
  const elapsed = at - state.lastAt;
  // Only the actual double tap uses the shorter window. The same prefix
  // may begin a longer shortcut (e.g. beans or boop).
  const timeout = state.buffer + letter === doubleTapShortcut ? EGG_TIMING.doubleBTapMs : EGG_TIMING.typingTimeoutMs;
  const prefix = elapsed >= 0 && elapsed <= timeout ? state.buffer : "";
  const sequence = (prefix + letter).slice(-maxLength);

  for (let start = 0; start < sequence.length; start++) {
    const candidate = sequence.slice(start);
    const match = entries.find(egg => egg.shortcut === candidate);
    if (match) return { state: initialShortcutState, effect: match.id };
    if (entries.some(egg => egg.shortcut.startsWith(candidate))) {
      return { state: { buffer: candidate, lastAt: at } };
    }
  }
  return { state: initialShortcutState };
}

export function editableShortcutTarget(target: EventTarget | null) {
  return target instanceof HTMLElement &&
    (target.isContentEditable || Boolean(target.closest(
      'input, textarea, select, [contenteditable]:not([contenteditable="false"]), [role="textbox"], [role="combobox"], [role="spinbutton"], [role="listbox"], form, dialog, [role="dialog"]',
    )));
}

export function recognizeShortcut(state: ShortcutState, key: string, at: number) {
  return recognizeIn(easterEggs, state, key, at);
}

export function activeDialog() {
  return Boolean(document.querySelector("dialog[open], [aria-modal='true'], [role='dialog']"));
}

/** One listener per mounted collection. Drop queued work and partial words on navigation. */
export function listenForShortcuts<Id extends string>(collection: EggCollection<Id>, escape: () => void) {
  let state = initialShortcutState;
  let alive = true;
  function reset() { state = initialShortcutState; }
  function handleKey(event: KeyboardEvent) {
    if (event.key === "Escape") {
      reset();
      escape();
      return;
    }
    const editing = editableShortcutTarget(event.target) || editableShortcutTarget(document.activeElement);
    if (shouldIgnoreShortcut(event, editing, activeDialog())) {
      if (!event.repeat) reset();
      return;
    }
    const next = recognizeIn(collection.entries, state, event.key, event.timeStamp);
    state = next.state;
    const effect = next.effect;
    // Dispatch after synchronous activity and wake listeners.
    if (effect) queueMicrotask(() => {
      if (alive && !document.hidden) collection.dispatch(effect);
    });
  }
  window.addEventListener("keydown", handleKey);
  window.addEventListener("blur", reset);
  document.addEventListener("visibilitychange", reset);
  return () => {
    alive = false;
    reset();
    window.removeEventListener("keydown", handleKey);
    window.removeEventListener("blur", reset);
    document.removeEventListener("visibilitychange", reset);
  };
}
