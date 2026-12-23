export const reducedMotionQuery = "(prefers-reduced-motion: reduce)";
export function motionPreference() {
  return window.matchMedia(reducedMotionQuery);
}
export function motionAllowed(hidden: boolean, reduced: boolean) {
  return !hidden && !reduced;
}
export function canAnimateDelights() {
  return motionAllowed(document.hidden, motionPreference().matches);
}
